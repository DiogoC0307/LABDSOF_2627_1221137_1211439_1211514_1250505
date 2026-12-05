package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
		holds(slot, MockTokens.MEMBER_ID);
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

	private org.springframework.test.web.servlet.ResultActions answer(Slot slot, String token, String decision)
			throws Exception {
		return mockMvc.perform(post("/api/v1/slots/" + slot.getId() + "/presence")
				.header(HttpHeaders.AUTHORIZATION, token)
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"decision\":\"" + decision + "\"}"));
	}

	private String assignmentStatus(Slot slot, UUID memberId) {
		return jdbc.queryForObject("SELECT status FROM assignment WHERE slot_id = ? AND member_id = ?", String.class,
				slot.getId(), memberId);
	}

	@Test
	@DisplayName("a coming answer is still coming when the week and the bell are read again")
	void comingIsStillThereWhenReadBack() throws Exception {
		Slot slot = saveShiftSlot(Instant.parse("2026-11-26T20:00:00Z"));
		holds(slot, MockTokens.MEMBER_ID);
		serviceAt("2026-11-25T20:00:00Z", 24).dispatchDuePrompts();

		answer(slot, MockTokens.member(), "COMING").andExpect(status().isAccepted())
				.andExpect(jsonPath("$.presenceStatus").value("COMING"))
				.andExpect(jsonPath("$.slotFreed").value(false));

		mockMvc.perform(get("/api/v1/piquetes/" + slot.getPiquete().getId())
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.slots[0].presenceStatus").value("COMING"));
		mockMvc.perform(get("/api/v1/notifications").header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[0].type").value("SHIFT_CONFIRMATION_REQUESTED"))
				.andExpect(jsonPath("$[0].presenceStatus").value("COMING"));
	}

	@Test
	@DisplayName("TC-SCRUM-172-01 member B answers for member A's slot: 403 and nothing changes")
	void anotherMemberCannotAnswerForTheSlot() throws Exception {
		Slot slot = saveShiftSlot(Instant.parse("2026-11-26T20:00:00Z"));
		holds(slot, MockTokens.MEMBER_ID);
		UUID memberBId = UUID.fromString("00000000-0000-4000-8000-000000000172");
		jdbc.update("INSERT INTO member (id, full_name, access_role) VALUES (?, 'Synthetic Member B', 'MEMBER') "
				+ "ON CONFLICT (id) DO NOTHING", memberBId);
		String memberB = MockTokens.bearer(memberBId, "MEMBER");

		answer(slot, memberB, "CANNOT_COME").andExpect(status().isForbidden());
		answer(slot, memberB, "COMING").andExpect(status().isForbidden());

		Slot unchanged = slots.findById(slot.getId()).orElseThrow();
		assertThat(unchanged.getStatus()).isEqualTo(SlotStatus.FILLED);
		assertThat(unchanged.getPresenceStatus()).isEqualTo(PresenceStatus.UNCONFIRMED);
		assertThat(assignmentStatus(slot, MockTokens.MEMBER_ID)).isEqualTo("CONFIRMED");
		assertThat(count("SELECT count(*) FROM cover_request WHERE slot_id = ?", slot.getId())).isZero();
		assertThat(count("SELECT count(*) FROM notification WHERE type = 'SLOT_OPENED'")).isZero();
	}

	@Test
	@DisplayName("TC-SCRUM-172-02 member A answers for their own slot: it works as before, and I can't come cancels their assignment")
	void theHolderAnswersAsBefore() throws Exception {
		Slot slot = saveShiftSlot(Instant.parse("2026-11-26T20:00:00Z"));
		holds(slot, MockTokens.MEMBER_ID);

		answer(slot, MockTokens.member(), "COMING").andExpect(status().isAccepted())
				.andExpect(jsonPath("$.presenceStatus").value("COMING"));
		answer(slot, MockTokens.member(), "CANNOT_COME").andExpect(status().isAccepted())
				.andExpect(jsonPath("$.slotFreed").value(true));

		assertThat(assignmentStatus(slot, MockTokens.MEMBER_ID)).isEqualTo("CANCELLED");
		assertThat(count("SELECT count(*) FROM cover_request WHERE slot_id = ?", slot.getId())).isEqualTo(1);
		// The slot is no longer theirs once they can't come
		answer(slot, MockTokens.member(), "COMING").andExpect(status().isForbidden());
	}

	@Test
	@DisplayName("a supervisor answers for the member holding the slot; an unknown slot is 404")
	void supervisorAnswersForTheHolder() throws Exception {
		Slot slot = saveShiftSlot(Instant.parse("2026-11-26T20:00:00Z"));
		holds(slot, MockTokens.MEMBER_ID);

		answer(slot, MockTokens.supervisor(), "COMING").andExpect(status().isAccepted());
		mockMvc.perform(post("/api/v1/slots/" + UUID.randomUUID() + "/presence")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"decision\":\"COMING\"}"))
				.andExpect(status().isNotFound());
	}

	@Test
	@DisplayName("SCRUM-172 AC3 the reminder jobs read only the slots whose shift starts within the window")
	void remindersReadOnlyTheWindow() {
		Instant now = Instant.parse("2026-11-25T20:00:00Z");
		Slot started = saveShiftSlot(now.minusSeconds(3600));
		Slot atNow = saveShiftSlot(now);
		Slot inside = saveShiftSlot(now.plusSeconds(3600));
		Slot edge = saveShiftSlot(now.plusSeconds(24 * 3600));
		Slot outside = saveShiftSlot(now.plusSeconds(25 * 3600));

		assertThat(slots.findByShiftStartsAtAfterAndShiftStartsAtLessThanEqual(now, now.plusSeconds(24 * 3600)))
				.extracting(Slot::getId)
				.containsExactlyInAnyOrder(inside.getId(), edge.getId())
				.doesNotContain(started.getId(), atNow.getId(), outside.getId());
	}
}
