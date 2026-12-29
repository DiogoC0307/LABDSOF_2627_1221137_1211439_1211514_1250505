package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import pt.isep.escala.escalaapi.notification.Notifications;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Asking a colleague to swap two published shifts (SCRUM-68). The colleague is told, with both shifts, and must have
 * the function of the shift they would take. A decline is shown to the member who asked, who can then ask someone
 * else. Inside the 2 h notice the app says to use "I can't come". The schedules are not changed (that is SCRUM-69).
 */
@SpringBootTest(properties = {
		"spring.rabbitmq.dynamic=true",
		"escala.shift-confirmation.poll-ms=3600000",
		"escala.cover.check-ms=3600000"
})
@AutoConfigureMockMvc
@Testcontainers
class SwapRequestIT {

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

	/** A Saturday far enough ahead that the 2 h notice does not apply. */
	private static final LocalDate SATURDAY = LocalDate.now(LISBON).plusDays(14)
			.with(TemporalAdjusters.nextOrSame(DayOfWeek.SATURDAY));

	private static final LocalDate TUESDAY = SATURDAY.with(TemporalAdjusters.previous(DayOfWeek.TUESDAY));

	private static final Instant SATURDAY_20 = SATURDAY.atTime(20, 0).atZone(LISBON).toInstant();

	private static final Instant SUNDAY_08 = SATURDAY.plusDays(1).atTime(8, 0).atZone(LISBON).toInstant();

	private static final Instant TUESDAY_08 = TUESDAY.atTime(8, 0).atZone(LISBON).toInstant();

	private static final Instant TUESDAY_20 = TUESDAY.atTime(20, 0).atZone(LISBON).toInstant();

	@Autowired
	MockMvc mockMvc;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	ObjectMapper objectMapper;

	@Autowired
	PiqueteRepository piquetes;

	@Autowired
	SlotRepository slots;

	@Autowired
	AssignmentRepository assignments;

	@Autowired
	SwapChecks swapChecks;

	@Autowired
	CoverRequestService covers;

	@Autowired
	Notifications notifications;

	@Test
	@DisplayName("TC-SCRUM-68-01 member A asks member B to swap Saturday and Tuesday, and B is told about both shifts")
	void askNotifiesTheColleagueWithBothShifts() throws Exception {
		Pair pair = drivers();

		MvcResult created = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(pair.asker()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(body(pair.saturdaySlot(), pair.tuesdaySlot())))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.status").value("PENDING"))
				.andReturn();
		assertMatches("POST", "/api/v1/swaps", 201, created);
		String swapId = objectMapper.readTree(created.getResponse().getContentAsString()).path("id").asString();

		JsonNode told = notification(pair.colleague(), "SWAP_REQUESTED", swapId);
		assertThat(Instant.parse(told.path("startsAt").asString())).isEqualTo(SATURDAY_20);
		assertThat(Instant.parse(told.path("endsAt").asString())).isEqualTo(SUNDAY_08);
		assertThat(Instant.parse(told.path("previousStartsAt").asString())).isEqualTo(TUESDAY_08);
		assertThat(Instant.parse(told.path("previousEndsAt").asString())).isEqualTo(TUESDAY_20);
		assertThat(told.path("role").asString()).isEqualTo("DRIVER");
		assertThat(told.path("counterpartRole").asString()).isEqualTo("DRIVER");
		assertThat(assignmentStatus(pair.saturdaySlot())).isEqualTo("CONFIRMED");
		assertThat(assignmentStatus(pair.tuesdaySlot())).isEqualTo("CONFIRMED");
	}

	@Test
	@DisplayName("TC-SCRUM-69-01 the colleague accepts and the two published shifts exchange holders")
	void acceptSwapsThePublishedShifts() throws Exception {
		Pair pair = drivers();
		String swapId = ask(pair.asker(), pair.saturdaySlot(), pair.tuesdaySlot());

		acceptAndCheck(pair, swapId);

		assertThat(holder(pair.saturdaySlot())).isEqualTo(pair.colleague());
		assertThat(holder(pair.tuesdaySlot())).isEqualTo(pair.asker());
		assertThat(notification(pair.asker(), "SWAP_APPLIED", swapId).path("type").asString()).isEqualTo("SWAP_APPLIED");
		assertThat(notification(pair.colleague(), "SWAP_APPLIED", swapId).path("type").asString()).isEqualTo("SWAP_APPLIED");
		assertThat(notification(MockTokens.SUPERVISOR_ID, "SWAP_APPLIED", swapId).path("type").asString())
				.isEqualTo("SWAP_APPLIED");
	}

	// The colleague accepts, and the worker finds each of them eligible for the shift they take (SCRUM-187)
	private void acceptAndCheck(Pair pair, String swapId) throws Exception {
		mockMvc.perform(post("/api/v1/swaps/" + swapId + "/accept")
						.header(HttpHeaders.AUTHORIZATION, token(pair.colleague())))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.status").value("PENDING"));
		jdbc.queryForList("SELECT id FROM swap_check WHERE swap_request_id = ?", UUID.class, UUID.fromString(swapId))
				.forEach(check -> swapChecks.onEvaluated(check, "ELIGIBLE", List.of(), "REGRAS_V4", Instant.now(),
						UUID.randomUUID()));
	}

	@Test
	@DisplayName("TC-SCRUM-218-04 after a swap neither member is asked about the shift they gave, nor told that they come to it; the swap is there")
	void aSwapWithdrawsTheConfirmationOfTheShiftGiven() throws Exception {
		Pair pair = drivers();
		askToConfirm(SATURDAY_20);
		askToConfirm(TUESDAY_08);
		mockMvc.perform(post("/api/v1/slots/" + pair.saturdaySlot() + "/presence")
						.header(HttpHeaders.AUTHORIZATION, token(pair.asker()))
						.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"COMING\"}"))
				.andExpect(status().isAccepted());
		assertThat(confirmations(pair.asker())).containsExactly(pair.saturdaySlot() + " COMING");
		assertThat(confirmations(pair.colleague())).containsExactly(pair.tuesdaySlot() + " asked");

		String swapId = ask(pair.asker(), pair.saturdaySlot(), pair.tuesdaySlot());
		acceptAndCheck(pair, swapId);

		assertThat(confirmations(pair.asker())).isEmpty();
		assertThat(confirmations(pair.colleague())).isEmpty();
		assertThat(notification(pair.asker(), "SWAP_APPLIED", swapId)).isNotNull();
		assertThat(notification(pair.colleague(), "SWAP_APPLIED", swapId)).isNotNull();
	}

	// The confirmation job, 12 h before a shift that starts then
	private void askToConfirm(Instant shiftStart) {
		new ShiftConfirmationService(slots, assignments, notifications,
				Clock.fixed(shiftStart.minus(Duration.ofHours(12)), ZoneOffset.UTC), 24, covers, 4).dispatchDuePrompts();
	}

	// The member's confirmations, newest first: the slot, and "asked" or their answer
	private List<String> confirmations(UUID memberId) throws Exception {
		List<String> found = new ArrayList<>();
		for (JsonNode each : notifications(token(memberId))) {
			if ("SHIFT_CONFIRMATION_REQUESTED".equals(each.path("type").asString())) {
				found.add(each.path("slotId").asString("") + " " + each.path("presenceStatus").asString("asked"));
			}
		}
		return found;
	}

	@Test
	@DisplayName("TC-SCRUM-79-04 the colleague accepts while the check is pending, and the shifts stay")
	void acceptWaitsForTheEvaluation() throws Exception {
		Pair pair = drivers();
		String swapId = ask(pair.asker(), pair.saturdaySlot(), pair.tuesdaySlot());

		mockMvc.perform(post("/api/v1/swaps/" + swapId + "/accept")
						.header(HttpHeaders.AUTHORIZATION, token(pair.colleague())))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.status").value("PENDING"));

		assertThat(holder(pair.saturdaySlot())).isEqualTo(pair.asker());
		assertThat(holder(pair.tuesdaySlot())).isEqualTo(pair.colleague());
		assertThat(jdbc.queryForObject(
				"SELECT count(*) FROM outbox_event o JOIN swap_check c ON o.payload LIKE '%' || c.id || '%' "
						+ "WHERE c.swap_request_id = ? AND o.payload LIKE '%\"purpose\":\"SWAP\"%'", Long.class,
				UUID.fromString(swapId)))
				.isEqualTo(2L);
	}

	@Test
	@DisplayName("TC-SCRUM-68-02 a decline is shown to the member who asked, who can then ask someone else")
	void declineIsShownAndSomeoneElseCanBeAsked() throws Exception {
		Pair pair = drivers();
		UUID other = member("Swap Other Driver", "DRIVER");
		Instant wednesdayStart = TUESDAY.plusDays(1).atTime(8, 0).atZone(LISBON).toInstant();
		Instant wednesdayEnd = TUESDAY.plusDays(1).atTime(20, 0).atZone(LISBON).toInstant();
		Slot wednesday = shift(SlotRole.DRIVER, wednesdayStart, wednesdayEnd);
		holds(wednesday, other);

		String swapId = ask(pair.asker(), pair.saturdaySlot(), pair.tuesdaySlot());
		mockMvc.perform(post("/api/v1/swaps/" + swapId + "/decline").header(HttpHeaders.AUTHORIZATION, token(pair.colleague())))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("DECLINED"));

		MvcResult opened = mockMvc.perform(get("/api/v1/swaps/" + swapId).header(HttpHeaders.AUTHORIZATION, token(pair.asker())))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.status").value("DECLINED"))
				.andReturn();
		assertMatches("GET", "/api/v1/swaps/{id}", 200, opened);
		assertThat(notification(pair.asker(), "SWAP_DECLINED", swapId).path("type").asString()).isEqualTo("SWAP_DECLINED");

		mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(pair.asker()))
						.contentType(MediaType.APPLICATION_JSON)
						.content(body(pair.saturdaySlot(), wednesday.getId())))
				.andExpect(status().isCreated())
				.andExpect(jsonPath("$.status").value("PENDING"))
				.andExpect(jsonPath("$.colleagueId").value(other.toString()));
	}

	@Test
	@DisplayName("TC-SCRUM-68 the colleague must have the function of the shift they would take")
	void refusesWhenTheColleagueDoesNotHaveTheFunction() throws Exception {
		UUID asker = member("Swap Function Asker", "DRIVER");
		UUID crew = member("Swap Function Crew", "CREW_MEMBER");
		Slot saturday = shift(SlotRole.DRIVER, SATURDAY_20, SUNDAY_08);
		Slot tuesday = shift(SlotRole.CREW_MEMBER, TUESDAY_08, TUESDAY_20);
		holds(saturday, asker);
		holds(tuesday, crew);

		String options = mockMvc.perform(get("/api/v1/swaps/options").param("slotId", saturday.getId().toString())
						.header(HttpHeaders.AUTHORIZATION, token(asker)))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		assertThat(options).doesNotContain(tuesday.getId().toString());

		MvcResult refused = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(asker))
						.contentType(MediaType.APPLICATION_JSON)
						.content(body(saturday.getId(), tuesday.getId())))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.errors[0].code").value("wrong_function"))
				.andReturn();
		assertMatches("POST", "/api/v1/swaps", 409, refused);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM swap_request WHERE requester_slot_id = ?", Integer.class,
				saturday.getId())).isZero();
	}

	@Test
	@DisplayName("TC-SCRUM-68-03 a shift in less than 2 h tells the member to use \"I can't come\"")
	void tooSoonPointsAtCannotCome() throws Exception {
		UUID asker = member("Swap Soon Asker", "DRIVER");
		UUID colleague = member("Swap Soon Colleague", "DRIVER");
		Instant start = Instant.now().plus(Duration.ofMinutes(90));
		Slot soon = shift(SlotRole.DRIVER, start, start.plus(Duration.ofHours(12)));
		Slot later = shift(SlotRole.DRIVER, SATURDAY_20, SUNDAY_08);
		holds(soon, asker);
		holds(later, colleague);

		MvcResult refused = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(asker))
						.contentType(MediaType.APPLICATION_JSON)
						.content(body(soon.getId(), later.getId())))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.errors[0].code").value("too_soon"))
				.andExpect(jsonPath("$.message").value("This shift starts in less than 2 hours. Use \"I can't come\" instead."))
				.andReturn();
		assertMatches("POST", "/api/v1/swaps", 409, refused);

		mockMvc.perform(get("/api/v1/swaps/options").param("slotId", soon.getId().toString())
						.header(HttpHeaders.AUTHORIZATION, token(asker)))
				.andExpect(status().isConflict())
				.andExpect(jsonPath("$.message").value("This shift starts in less than 2 hours. Use \"I can't come\" instead."));
	}

	private Pair drivers() throws Exception {
		UUID asker = member("Swap Saturday Driver", "DRIVER");
		UUID colleague = member("Swap Tuesday Driver", "DRIVER");
		Slot saturday = shift(SlotRole.DRIVER, SATURDAY_20, SUNDAY_08);
		Slot tuesday = shift(SlotRole.DRIVER, TUESDAY_08, TUESDAY_20);
		holds(saturday, asker);
		holds(tuesday, colleague);
		return new Pair(asker, colleague, saturday.getId(), tuesday.getId());
	}

	private String ask(UUID asker, UUID ownSlot, UUID colleagueSlot) throws Exception {
		String response = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(asker))
						.contentType(MediaType.APPLICATION_JSON).content(body(ownSlot, colleagueSlot)))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return objectMapper.readTree(response).path("id").asString();
	}

	private UUID member(String name, String... functions) throws Exception {
		String list = Arrays.stream(functions).map(each -> "\"" + each + "\"").collect(Collectors.joining(","));
		String licences = List.of(functions).contains("DRIVER")
				? "[{\"licenceClass\":\"C\",\"expiresOn\":\"2033-06-30\"}]"
				: "[]";
		String body = """
				{"fullName":"%s","rank":"FIREFIGHTER_1ST_CLASS","serviceType":"PROFESSIONAL","rosterStatus":"ACTIVE_ROSTER","withinAgeLimit":true,
				 "contact":null,"functions":[%s],"licences":%s,"certifications":[]}
				""".formatted(name, list, licences);
		String response = mockMvc.perform(post("/api/v1/members").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return UUID.fromString(objectMapper.readTree(response).path("id").asString());
	}

	private Slot shift(SlotRole role, Instant start, Instant end) {
		LocalDate day = start.atZone(LISBON).toLocalDate();
		Piquete piquete = new Piquete(UUID.randomUUID(), day);
		piquete.schedule(day, ShiftPeriod.DAY, start, end, 1);
		Slot slot = new Slot(UUID.randomUUID(), role, SlotStatus.FILLED, UUID.randomUUID(), start);
		piquete.addSlot(slot);
		piquetes.save(piquete);
		return slot;
	}

	private void holds(Slot slot, UUID memberId) {
		UUID publication = UUID.randomUUID();
		jdbc.update("INSERT INTO week_publication (id, week, status, requested_by, plan, created_at) "
				+ "VALUES (?, '2026-W49', 'PUBLISHED', ?, '{}', now())", publication, MockTokens.SUPERVISOR_ID);
		UUID piqueteId = jdbc.queryForObject("SELECT piquete_id FROM slot WHERE id = ?", UUID.class, slot.getId());
		Assignment assignment = new Assignment(UUID.randomUUID(), publication, piqueteId, slot.getId(), memberId,
				slot.getRole(), slot.getShiftStartsAt(), slot.getShiftStartsAt().plus(Duration.ofHours(12)), Instant.now());
		assignment.confirm(Instant.now());
		assignments.save(assignment);
	}

	private UUID holder(UUID slotId) {
		return jdbc.queryForObject(
				"SELECT member_id FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'", UUID.class, slotId);
	}

	private String assignmentStatus(UUID slotId) {
		return jdbc.queryForObject("SELECT status FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'", String.class,
				slotId);
	}

	private JsonNode notification(UUID memberId, String type, String swapId) throws Exception {
		// The seeded supervisor is only signed in with the supervisor role. A member token for that id stays anonymous.
		String authorization = MockTokens.SUPERVISOR_ID.equals(memberId) ? MockTokens.supervisor() : token(memberId);
		JsonNode found = null;
		for (JsonNode each : notifications(authorization)) {
			if (type.equals(each.path("type").asString()) && swapId.equals(each.path("swapRequestId").asString())) {
				found = each;
			}
		}
		assertThat(found).isNotNull();
		return found;
	}

	private JsonNode notifications(String authorization) throws Exception {
		String body = mockMvc.perform(get("/api/v1/notifications").header(HttpHeaders.AUTHORIZATION, authorization))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		assertThat(Contracts.responseErrors("GET", "/api/v1/notifications", 200, "application/json", body)).isEmpty();
		return objectMapper.readTree(body);
	}

	private static String token(UUID memberId) {
		return MockTokens.bearer(memberId, "MEMBER");
	}

	private static String body(UUID ownSlot, UUID colleagueSlot) {
		return "{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(ownSlot, colleagueSlot);
	}

	private void assertMatches(String method, String template, int status, MvcResult result) throws Exception {
		assertThat(Contracts.responseErrors(method, template, status, "application/json",
				result.getResponse().getContentAsString())).isEmpty();
	}

	private record Pair(UUID asker, UUID colleague, UUID saturdaySlot, UUID tuesdaySlot) {
	}
}
