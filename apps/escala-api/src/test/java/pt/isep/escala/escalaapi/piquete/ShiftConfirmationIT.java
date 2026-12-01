package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.notification.Notifications;

@SpringBootTest(properties = {
		"spring.rabbitmq.dynamic=true",
		"escala.shift-confirmation.poll-ms=3600000"
})
@AutoConfigureMockMvc
@Testcontainers
class ShiftConfirmationIT {

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	PiqueteRepository piquetes;

	@Autowired
	SlotRepository slots;

	@Autowired
	CoverRequestService covers;

	@Autowired
	AssignmentRepository assignments;

	@Autowired
	Notifications notifications;

	@Autowired
	JdbcTemplate jdbc;

	private ShiftConfirmationService serviceAt(String now, long advanceHours) {
		return new ShiftConfirmationService(slots, assignments, notifications,
				Clock.fixed(Instant.parse(now), ZoneOffset.UTC), advanceHours, covers, 4);
	}

	// The member holds the slot through a CONFIRMED assignment, as a published week leaves it
	private void holds(Slot slot, UUID memberId) {
		Instant start = slot.getShiftStartsAt();
		UUID publication = UUID.randomUUID();
		jdbc.update("INSERT INTO week_publication (id, week, status, requested_by, plan, created_at) "
				+ "VALUES (?, '2026-W48', 'PUBLISHED', ?, '{}', now())", publication, MockTokens.SUPERVISOR_ID);
		Assignment assignment = new Assignment(UUID.randomUUID(), publication, slot.getPiquete().getId(), slot.getId(), memberId,
				slot.getRole(), start, start.plusSeconds(12 * 3600), Instant.now());
		assignment.confirm(Instant.now());
		assignments.save(assignment);
	}

	private List<String> confirmationNotifications(UUID memberId) {
		return jdbc.queryForList(
				"SELECT slot_id || '|' || week FROM notification WHERE member_id = ? AND type = 'SHIFT_CONFIRMATION_REQUESTED'",
				String.class, memberId);
	}

	@BeforeEach
	void clean() {
		jdbc.update("DELETE FROM notification");
		jdbc.update("DELETE FROM cover_request");
		jdbc.update("DELETE FROM assignment");
		jdbc.update("DELETE FROM week_publication");
		piquetes.deleteAll();
	}

	private Slot saveShiftSlot(Instant shiftStartsAt) {
		Piquete piquete = new Piquete(UUID.randomUUID(), shiftStartsAt.atZone(ZoneOffset.UTC).toLocalDate());
		Slot slot = new Slot(UUID.randomUUID(), SlotRole.CREW_MEMBER, SlotStatus.FILLED, UUID.randomUUID(), shiftStartsAt);
		piquete.addSlot(slot);
		piquetes.save(piquete);
		return slot;
	}

	@Test
	@DisplayName("TC-SCRUM-70-01 shift tomorrow at 20:00 sends confirmation prompt at 20:00 today")
	void ac1Prompts24HoursBeforeShift() {
		Instant shiftTomorrowAt2000 = Instant.parse("2026-11-26T20:00:00Z");
		Instant nowTodayAt2000 = Instant.parse("2026-11-25T20:00:00Z");
		Slot slot = saveShiftSlot(shiftTomorrowAt2000);

		holds(slot, MockTokens.MEMBER_ID);
		var service = serviceAt(nowTodayAt2000.toString(), 24);
		List<PresencePrompt> prompts = service.dispatchDuePrompts();

		assertThat(prompts).hasSize(1);
		assertThat(prompts.get(0).slotId()).isEqualTo(slot.getId());
		assertThat(prompts.get(0).message())
				.isEqualTo("Confirm your shift tomorrow at 20:00: I'm coming / I can't come");
		assertThat(confirmationNotifications(MockTokens.MEMBER_ID)).containsExactly(slot.getId() + "|2026-W48");
		assertThat(service.dispatchDuePrompts()).as("asked only once").isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-70-02 when advance is set to 12 h, prompt is sent at 12 h before shift, not at 24 h")
	void ac2PromptsAt12HoursWhenConfigured() {
		Instant shiftTomorrowAt2000 = Instant.parse("2026-11-26T20:00:00Z");
		Slot slot = saveShiftSlot(shiftTomorrowAt2000);
		holds(slot, MockTokens.MEMBER_ID);

		assertThat(serviceAt("2026-11-25T20:00:00Z", 12).dispatchDuePrompts()).isEmpty();
		assertThat(confirmationNotifications(MockTokens.MEMBER_ID)).isEmpty();

		List<PresencePrompt> prompts = serviceAt("2026-11-26T08:00:00Z", 12).dispatchDuePrompts();
		assertThat(prompts).hasSize(1);
		assertThat(prompts.get(0).message())
				.isEqualTo("Confirm your shift today at 20:00: I'm coming / I can't come");
		assertThat(confirmationNotifications(MockTokens.MEMBER_ID)).hasSize(1);
	}

	@Test
	@DisplayName("TC-SCRUM-70-03 member answers I'm coming then later presses I can't come: slot is freed")
	void ac3CannotComeAfterComingFreesSlot() throws Exception {
		Slot slot = saveShiftSlot(Instant.parse("2026-11-26T20:00:00Z"));
		String url = "/api/v1/slots/" + slot.getId() + "/presence";

		mockMvc.perform(post(url)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"decision\":\"COMING\"}"))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.presenceStatus").value("COMING"))
				.andExpect(jsonPath("$.slotStatus").value("FILLED"))
				.andExpect(jsonPath("$.slotFreed").value(false));

		mockMvc.perform(post(url)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"decision\":\"CANNOT_COME\"}"))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.presenceStatus").value("CANNOT_COME"))
				.andExpect(jsonPath("$.slotStatus").value("OPEN"))
				.andExpect(jsonPath("$.slotFreed").value(true));
	}

	private long count(String sql, Object... args) {
		return jdbc.queryForObject(sql, Long.class, args);
	}

	@Test
	@DisplayName("TC-SCRUM-71-01 member says I can't come: slot open, cover request created, supervisor informed")
	void scrum71Ac1CannotComeOpensSlotAndInformsSupervisor() throws Exception {
		Slot slot = saveShiftSlot(Instant.parse("2026-11-26T20:00:00Z"));
		holds(slot, MockTokens.MEMBER_ID);

		mockMvc.perform(post("/api/v1/slots/" + slot.getId() + "/presence")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"decision\":\"CANNOT_COME\"}"))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.slotStatus").value("OPEN"));

		assertThat(slots.findById(slot.getId()).orElseThrow().getStatus()).isEqualTo(SlotStatus.OPEN);
		assertThat(count("SELECT count(*) FROM cover_request WHERE slot_id = ? AND reason = 'CANNOT_COME' AND status = 'OPEN'",
				slot.getId())).isEqualTo(1);
		assertThat(count("SELECT count(*) FROM notification WHERE type = 'SLOT_OPENED' AND reason = 'CANNOT_COME'"))
				.isPositive();
	}

	@Test
	@DisplayName("TC-SCRUM-71-02 no answer 4 h before the shift: slot opened as in AC1 and the member is told")
	void scrum71Ac2NoAnswerByDeadlineOpensSlot() {
		Instant shift = Instant.parse("2026-11-26T20:00:00Z");
		Slot slot = saveShiftSlot(shift);
		holds(slot, MockTokens.MEMBER_ID);
		serviceAt("2026-11-25T20:00:00Z", 24).dispatchDuePrompts();

		assertThat(serviceAt("2026-11-26T15:59:00Z", 24).expireUnanswered()).as("before the deadline").isEmpty();
		assertThat(slots.findById(slot.getId()).orElseThrow().getStatus()).isEqualTo(SlotStatus.FILLED);

		assertThat(serviceAt("2026-11-26T16:00:00Z", 24).expireUnanswered()).containsExactly(slot.getId());

		Slot opened = slots.findById(slot.getId()).orElseThrow();
		assertThat(opened.getStatus()).isEqualTo(SlotStatus.OPEN);
		assertThat(opened.getPresenceStatus()).isEqualTo(PresenceStatus.NO_ANSWER);
		assertThat(count("SELECT count(*) FROM cover_request WHERE slot_id = ? AND reason = 'NO_ANSWER' AND status = 'OPEN'",
				slot.getId())).isEqualTo(1);
		assertThat(count("SELECT count(*) FROM notification WHERE type = 'SLOT_OPENED' AND reason = 'NO_ANSWER'"))
				.isPositive();
		assertThat(count("SELECT count(*) FROM notification WHERE member_id = ? AND type = 'SHIFT_CONFIRMATION_EXPIRED' "
				+ "AND slot_id = ?", MockTokens.MEMBER_ID, slot.getId())).isEqualTo(1);
		assertThat(serviceAt("2026-11-26T16:30:00Z", 24).expireUnanswered()).as("only once").isEmpty();
	}

	@Test
	@DisplayName("a member who answered, or was asked too late to answer, keeps the slot at the deadline")
	void answeredOrAskedTooLateKeepsSlot() {
		Slot answered = saveShiftSlot(Instant.parse("2026-11-26T20:00:00Z"));
		holds(answered, MockTokens.MEMBER_ID);
		serviceAt("2026-11-25T20:00:00Z", 24).dispatchDuePrompts();
		Slot coming = slots.findById(answered.getId()).orElseThrow();
		coming.recordPresence(PresenceRequest.PresenceDecision.COMING);
		slots.save(coming);

		Slot late = saveShiftSlot(Instant.parse("2026-11-27T20:00:00Z"));
		holds(late, MockTokens.MEMBER_ID);
		serviceAt("2026-11-27T17:00:00Z", 24).dispatchDuePrompts();

		assertThat(serviceAt("2026-11-27T17:30:00Z", 24).expireUnanswered()).isEmpty();
		assertThat(slots.findById(answered.getId()).orElseThrow().getStatus()).isEqualTo(SlotStatus.FILLED);
		assertThat(slots.findById(late.getId()).orElseThrow().getStatus()).isEqualTo(SlotStatus.FILLED);
	}
}
