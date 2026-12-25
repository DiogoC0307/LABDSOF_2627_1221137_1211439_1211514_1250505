package pt.isep.escala.escalaapi.extrahours;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * A professional registers a shift extension or an off-hours call-out and a supervisor decides (SCRUM-84). Every answer
 * is checked against contracts/openapi.yaml. The time is fixed on a Wednesday, 10:00 in Lisbon. Synthetic data only.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class ExtraHoursIT {

	private static final Instant NOW = Instant.parse("2026-12-09T10:00:00Z");

	private static final String ALL = "/api/v1/extra-hours";
	private static final String REVIEWS = ALL + "/reviews";
	private static final String REASON = "Synthetic reason 84";

	@TestConfiguration
	static class FixedClock {

		@Bean
		@Primary
		Clock fixedClock() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	ObjectMapper objectMapper;

	private UUID professional;
	private UUID otherSupervisor;

	@BeforeEach
	void people() {
		professional = person("Extra Professional", "MEMBER", "PROFESSIONAL");
		otherSupervisor = person("Extra Supervisor", "SUPERVISOR", "VOLUNTEER");
	}

	@AfterEach
	void clean() {
		jdbc.update("DELETE FROM notification");
		jdbc.update("DELETE FROM extra_hours_request");
		jdbc.update("DELETE FROM assignment");
		jdbc.update("DELETE FROM week_publication");
		jdbc.update("DELETE FROM member WHERE full_name LIKE 'Extra %'");
		jdbc.update("UPDATE hour_limits SET extra_professional = 10");
	}

	@Test
	@DisplayName("TC-SCRUM-84-01 an extension starts when the shift ended, waits for approval and tells every supervisor")
	void registersAnExtension() throws Exception {
		UUID slot = shift(professional, "2026-12-08T08:00:00Z", "2026-12-08T20:00:00Z");

		// The start sent is ignored: it comes from the shift
		JsonNode saved = json(register("""
				{"kind":"EXTENSION","slotId":"%s","startsAt":"2026-12-08T10:00:00Z","endsAt":"2026-12-08T22:30:00Z","reason":" %s "}"""
				.formatted(slot, REASON)), 201);

		assertThat(saved.path("status").asString()).isEqualTo("WAITING");
		assertThat(saved.path("shiftStartsAt").asString()).isEqualTo("2026-12-08T08:00:00Z");
		assertThat(saved.path("startsAt").asString()).isEqualTo("2026-12-08T20:00:00Z");
		assertThat(saved.path("endsAt").asString()).isEqualTo("2026-12-08T22:30:00Z");
		assertThat(saved.path("reason").asString()).isEqualTo(REASON);
		for (UUID supervisor : List.of(MockTokens.SUPERVISOR_ID, otherSupervisor)) {
			assertThat(notified(supervisor)).containsExactly("EXTRA_HOURS_REQUESTED");
		}
		assertThat(notified(professional)).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-84-01 a call-out is saved with its start, end and reason, the notification says when, and the reason is not logged")
	void registersACallOut(CapturedOutput output) throws Exception {
		JsonNode saved = json(callOut("2026-12-08T21:00:00Z", "2026-12-08T23:00:00Z"), 201);

		assertThat(saved.path("status").asString()).isEqualTo("WAITING");
		assertThat(saved.path("shiftStartsAt").isNull()).isTrue();
		JsonNode mine = json(send("GET", ALL, ALL, bearer(), null), 200);
		assertThat(mine).hasSize(1);
		assertThat(mine.get(0).path("id").asString()).isEqualTo(saved.path("id").asString());
		JsonNode told = json(send("GET", "/api/v1/notifications", "/api/v1/notifications", MockTokens.supervisor(), null), 200)
				.get(0);
		assertThat(told.path("extraHoursId").asString()).isEqualTo(saved.path("id").asString());
		assertThat(told.path("startsAt").asString()).isEqualTo("2026-12-08T21:00:00Z");
		assertThat(told.path("endsAt").asString()).isEqualTo("2026-12-08T23:00:00Z");
		assertThat(told.path("week").asString()).isEqualTo("2026-W50");
		assertThat(output.getAll()).doesNotContain(REASON);
	}

	@Test
	@DisplayName("TC-SCRUM-84-02 any supervisor approves: the hours count in their week, split at Monday 00:00, and the member is told")
	void approved() throws Exception {
		String first = id(callOut("2026-12-06T22:00:00Z", "2026-12-07T03:00:00Z"));
		String second = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T08:00:00Z"));

		JsonNode approved = json(approve(first, volunteerSupervisor(), 0), 200);

		assertThat(approved.path("request").path("status").asString()).isEqualTo("APPROVED");
		assertThat(approved.path("weeks")).hasSize(2);
		assertThat(approved.path("weeks").get(0).path("week").asString()).isEqualTo("2026-W49");
		assertThat(approved.path("weeks").get(0).path("requestMinutes").asLong()).isEqualTo(120);
		assertThat(approved.path("weeks").get(1).path("requestMinutes").asLong()).isEqualTo(180);
		assertThat(notified(professional)).containsExactly("EXTRA_HOURS_APPROVED");
		JsonNode reviews = reviews(MockTokens.supervisor());
		assertThat(reviews.path("decided").get(0).path("request").path("id").asString()).isEqualTo(first);
		JsonNode waiting = reviews.path("toDecide").get(0);
		assertThat(waiting.path("memberName").asString()).isEqualTo("Extra Professional");
		assertThat(waiting.path("weeks").get(0).path("approvedMinutes").asLong()).isEqualTo(180);
		assertThat(waiting.path("weeks").get(0).path("limitHours").asInt()).isEqualTo(10);
		// 3 h approved and 8 h more: above 10 h it is a warning, and approving is still allowed
		assertThat(waiting.path("weeks").get(0).path("overLimit").asBoolean()).isTrue();
		json(approve(second, MockTokens.supervisor(), 0), 200);
		assertThat(status(second)).isEqualTo("APPROVED");
	}

	@Test
	@DisplayName("TC-SCRUM-84-02 exactly the corps' limit, as the admin set it, is not above it")
	void atTheLimit() throws Exception {
		jdbc.update("UPDATE hour_limits SET extra_professional = 2");
		callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z");
		assertThat(reviews(MockTokens.supervisor()).path("toDecide").get(0).path("weeks").get(0).path("overLimit")
				.asBoolean()).isFalse();
		jdbc.update("UPDATE hour_limits SET extra_professional = 1");
		assertThat(reviews(MockTokens.supervisor()).path("toDecide").get(0).path("weeks").get(0).path("overLimit")
				.asBoolean()).isTrue();
	}

	@Test
	@DisplayName("TC-SCRUM-84-02 the same decision again gives the same answer, a different one 409, and the member is told once")
	void decidedOnce() throws Exception {
		String id = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"));
		json(approve(id, MockTokens.supervisor(), 0), 200);

		assertThat(json(approve(id, MockTokens.supervisor(), 0), 200).path("version").asLong()).isEqualTo(1);
		refused(approve(id, volunteerSupervisor(), 0), "not_waiting");
		refused(reject(id, MockTokens.supervisor(), 1, "Too late"), "not_waiting");
		assertThat(status(id)).isEqualTo("APPROVED");
		assertThat(notified(professional)).containsExactly("EXTRA_HOURS_APPROVED");
	}

	@Test
	@DisplayName("TC-SCRUM-84-02 of two supervisors who decide at once, only one decision is stored")
	void decidedAtOnce() throws Exception {
		String id = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"));

		List<Integer> answers = atOnce(() -> approve(id, MockTokens.supervisor(), 0),
				() -> reject(id, volunteerSupervisor(), 0, "Not agreed"));

		assertThat(answers).containsExactlyInAnyOrder(200, 409);
		assertThat(notified(professional)).hasSize(1);
	}

	@Test
	@DisplayName("TC-SCRUM-84-03 a rejection needs a reason; the member sees it and is told")
	void rejected() throws Exception {
		String id = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"));
		invalid(reject(id, MockTokens.supervisor(), 0, "  "), "reason", "required");
		invalid(reject(id, MockTokens.supervisor(), 0, "x".repeat(501)), "reason", "too_long");
		assertThat(status(id)).isEqualTo("WAITING");
		refused(contest(id, bearer(), "Too early"), "cannot_contest");

		json(reject(id, MockTokens.supervisor(), 0, "Not on the call list"), 200);
		JsonNode mine = json(send("GET", ALL, ALL, bearer(), null), 200).get(0);
		assertThat(mine.path("status").asString()).isEqualTo("REJECTED");
		assertThat(mine.path("rejectionReason").asString()).isEqualTo("Not on the call list");
		assertThat(notified(professional)).containsExactly("EXTRA_HOURS_REJECTED");
	}

	@Test
	@DisplayName("TC-SCRUM-84-03 the member contests a rejection once, with a comment that the supervisors see")
	void contested() throws Exception {
		String id = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"));
		reject(id, MockTokens.supervisor(), 0, "Not on the call list");

		invalid(contest(id, bearer(), ""), "comment", "required");
		assertThat(json(contest(id, bearer(), "The duty officer called me"), 200).path("status").asString())
				.isEqualTo("CONTESTED");
		// The same tap again changes nothing; another comment is a second contest
		json(contest(id, bearer(), "The duty officer called me"), 200);
		refused(contest(id, bearer(), "Another comment"), "cannot_contest");
		assertThat(notified(otherSupervisor)).containsExactly("EXTRA_HOURS_CONTESTED", "EXTRA_HOURS_REQUESTED");
		JsonNode review = reviews(volunteerSupervisor()).path("toDecide").get(0).path("request");
		assertThat(review.path("contestComment").asString()).isEqualTo("The duty officer called me");
		assertThat(review.path("rejectionReason").asString()).isEqualTo("Not on the call list");
	}

	@Test
	@DisplayName("TC-SCRUM-84-03 a contested request can be approved")
	void contestedAndApproved() throws Exception {
		String id = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"));
		reject(id, MockTokens.supervisor(), 0, "No");
		contest(id, bearer(), "Yes");

		json(approve(id, MockTokens.supervisor(), 2), 200);

		assertThat(status(id)).isEqualTo("APPROVED");
	}

	@Test
	@DisplayName("TC-SCRUM-84-04 rejected again, by the same supervisor too, is final: it cannot be contested nor decided")
	void rejectedAgain() throws Exception {
		String id = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"));
		reject(id, MockTokens.supervisor(), 0, "No");
		contest(id, bearer(), "Yes");

		// A retry of the first rejection, or one from a page not loaded again, is not the final one
		json(reject(id, MockTokens.supervisor(), 0, "No"), 200);
		refused(reject(id, volunteerSupervisor(), 0, "No"), "not_waiting");
		assertThat(status(id)).isEqualTo("CONTESTED");

		JsonNode last = json(reject(id, MockTokens.supervisor(), 2, "Still no"), 200).path("request");
		assertThat(last.path("status").asString()).isEqualTo("REJECTED_AGAIN");
		assertThat(last.path("rejectionReason").asString()).isEqualTo("No");
		assertThat(last.path("finalRejectionReason").asString()).isEqualTo("Still no");
		assertThat(notified(professional)).containsExactly("EXTRA_HOURS_REJECTED", "EXTRA_HOURS_REJECTED_AGAIN");
		refused(contest(id, bearer(), "Once more"), "cannot_contest");
		refused(approve(id, MockTokens.supervisor(), 3), "not_waiting");
	}

	@ParameterizedTest(name = "{0} to {1}: {2} {3}")
	@CsvSource({
			"2026-12-08T02:00:00Z, 2026-12-08T01:00:00Z, endsAt, ends_before_start",
			"2026-12-08T02:00:00Z, 2026-12-08T02:00:00Z, endsAt, ends_before_start",
			"2026-12-08T02:00:10Z, 2026-12-08T02:00:50Z, endsAt, ends_before_start",
			"2026-12-09T10:01:00Z, 2026-12-09T11:00:00Z, startsAt, in_the_future",
			"2026-12-09T09:00:00Z, 2026-12-09T10:01:00Z, endsAt, in_the_future",
			"2026-12-08T01:00:00Z, 2026-12-09T01:01:00Z, endsAt, over_24_hours",
			"2026-11-09T09:59:00Z, 2026-11-09T11:00:00Z, startsAt, too_old" })
	@DisplayName("TC-SCRUM-84-05, TC-SCRUM-84-08 a time that cannot be is refused with the field and a code, and nothing is saved")
	void invalidTimes(String startsAt, String endsAt, String field, String code) throws Exception {
		invalid(callOut(startsAt, endsAt), field, code);
		assertThat(count()).isZero();
		assertThat(notified(MockTokens.SUPERVISOR_ID)).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-84-08 the bounds are accepted: exactly 24 h, an end now, and a start exactly 30 days ago")
	void bounds() throws Exception {
		json(callOut("2026-12-08T10:00:00Z", "2026-12-09T10:00:00Z"), 201);
		json(callOut("2026-11-09T10:00:00Z", "2026-11-09T11:00:00Z"), 201);
	}

	@Test
	@DisplayName("TC-SCRUM-84-05 a request without a kind, a reason, a start or a slot is refused, by field")
	void missingFields() throws Exception {
		invalid(register("{\"reason\":\"a\"}"), "kind", "required");
		invalid(register("{\"kind\":\"CALL_OUT\",\"reason\":\"a\"}"), "startsAt", "required");
		invalid(register("{\"kind\":\"EXTENSION\",\"reason\":\"a\"}"), "slotId", "required");
		invalid(register("{\"kind\":\"CALL_OUT\",\"startsAt\":\"2026-12-08T01:00:00Z\",\"reason\":\" \"}"), "reason", "required");
		invalid(register("{\"kind\":\"OTHER\",\"reason\":\"a\"}"), "kind", "invalid");
		assertThat(count()).isZero();
	}

	@Test
	@DisplayName("TC-SCRUM-84-06 a volunteer gets 403 and nothing is saved, a supervisor or an admin who is a professional may register")
	void onlyProfessionals() throws Exception {
		String body = body("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z");
		assertThat(send("POST", ALL, ALL, MockTokens.member(), body).getStatus()).isEqualTo(403);
		assertThat(send("POST", ALL, ALL, volunteerSupervisor(), body).getStatus()).isEqualTo(403);
		assertThat(send("POST", ALL, ALL, null, body).getStatus()).isEqualTo(401);
		assertThat(count()).isZero();

		assertThat(send("POST", ALL, ALL, MockTokens.admin(), body).getStatus()).isEqualTo(201);
	}

	@Test
	@DisplayName("TC-SCRUM-84-06 a member never decides nor lists what waits, and another member's request is not found")
	void onlyTheirOwn() throws Exception {
		String id = id(callOut("2026-12-08T00:00:00Z", null));
		assertThat(send("GET", REVIEWS, REVIEWS, bearer(), null).getStatus()).isEqualTo(403);
		assertThat(approve(id, bearer(), 0).getStatus()).isEqualTo(403);
		assertThat(reject(id, MockTokens.admin(), 0, "No").getStatus()).isEqualTo(403);
		assertThat(addEnd(id, MockTokens.member(), "2026-12-08T02:00:00Z").getStatus()).isEqualTo(404);
		assertThat(contest(id, MockTokens.member(), "Mine").getStatus()).isEqualTo(404);
		assertThat(json(send("GET", ALL, ALL, MockTokens.member(), null), 200)).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-84-07 without an end it is in progress and nobody is asked; the end makes it wait and asks the supervisors")
	void inProgressThenEnded() throws Exception {
		JsonNode open = json(callOut("2026-12-09T08:00:00Z", null), 201);
		String id = open.path("id").asString();
		assertThat(open.path("status").asString()).isEqualTo("IN_PROGRESS");
		assertThat(notified(MockTokens.SUPERVISOR_ID)).isEmpty();
		assertThat(reviews(MockTokens.supervisor()).path("toDecide")).isEmpty();
		assertThat(approve(id, MockTokens.supervisor(), 0).getStatus()).isEqualTo(404);
		invalid(callOut("2026-12-09T09:00:00Z", null), "startsAt", "overlaps_request");

		invalid(addEnd(id, bearer(), "2026-12-09T10:01:00Z"), "endsAt", "in_the_future");
		invalid(addEnd(id, bearer(), "2026-12-09T08:00:00Z"), "endsAt", "ends_before_start");
		assertThat(status(id)).isEqualTo("IN_PROGRESS");

		assertThat(json(addEnd(id, bearer(), "2026-12-09T09:30:00Z"), 200).path("status").asString()).isEqualTo("WAITING");
		json(addEnd(id, bearer(), "2026-12-09T09:30:00Z"), 200);
		refused(addEnd(id, bearer(), "2026-12-09T09:45:00Z"), "not_in_progress");
		assertThat(notified(MockTokens.SUPERVISOR_ID)).containsExactly("EXTRA_HOURS_REQUESTED");
	}

	@Test
	@DisplayName("TC-SCRUM-84-07 one in progress is allowed with a shift later on, but not during a shift")
	void inProgressAndShifts() throws Exception {
		shift(professional, "2026-12-09T20:00:00Z", "2026-12-10T08:00:00Z");
		json(callOut("2026-12-09T10:00:00Z", null), 201);

		UUID onDuty = person("Extra On Duty", "MEMBER", "PROFESSIONAL");
		shift(onDuty, "2026-12-09T08:00:00Z", "2026-12-09T20:00:00Z");
		invalid(send("POST", ALL, ALL, MockTokens.bearer(onDuty, "MEMBER"), body("2026-12-09T10:00:00Z", null)), "startsAt",
				"overlaps_shift");
	}

	@Test
	@DisplayName("TC-SCRUM-84-08 a time over one of the member's shifts is refused; touching the shift is not an overlap")
	void overlappingAShift() throws Exception {
		shift(professional, "2026-12-08T08:00:00Z", "2026-12-08T20:00:00Z");
		invalid(callOut("2026-12-08T19:59:00Z", "2026-12-08T21:00:00Z"), "endsAt", "overlaps_shift");
		invalid(callOut("2026-12-08T06:00:00Z", "2026-12-08T21:00:00Z"), "endsAt", "overlaps_shift");
		assertThat(count()).isZero();
		json(callOut("2026-12-08T20:00:00Z", "2026-12-08T21:00:00Z"), 201);
		json(callOut("2026-12-08T07:00:00Z", "2026-12-08T08:00:00Z"), 201);
	}

	@Test
	@DisplayName("TC-SCRUM-84-08 an extension is refused for another member's shift, one that has not ended, and one that ended over 30 days ago")
	void extensionOfTheWrongShift() throws Exception {
		UUID theirs = shift(MockTokens.ADMIN_ID, "2026-12-08T08:00:00Z", "2026-12-08T20:00:00Z");
		UUID now = shift(professional, "2026-12-09T08:00:00Z", "2026-12-09T20:00:00Z");
		UUID old = shift(professional, "2026-11-08T08:00:00Z", "2026-11-08T20:00:00Z");
		invalid(extension(theirs), "slotId", "unknown_shift");
		invalid(extension(now), "slotId", "shift_not_ended");
		invalid(extension(old), "slotId", "too_old");
		assertThat(count()).isZero();
	}

	@Test
	@DisplayName("TC-SCRUM-84-08 another request blocks its time, except one rejected only once; that one can then no longer be contested")
	void overlappingARequest() throws Exception {
		String first = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"));
		invalid(callOut("2026-12-08T01:00:00Z", "2026-12-08T03:00:00Z"), "endsAt", "overlaps_request");
		json(callOut("2026-12-08T02:00:00Z", "2026-12-08T03:00:00Z"), 201);

		reject(first, MockTokens.supervisor(), 0, "Wrong times");
		json(callOut("2026-12-08T00:30:00Z", "2026-12-08T02:00:00Z"), 201);
		refused(contest(first, bearer(), "It was right"), "time_taken");
		assertThat(status(first)).isEqualTo("REJECTED");
	}

	@Test
	@DisplayName("TC-SCRUM-84-08 the final rejection still blocks its time")
	void finalRejectionBlocks() throws Exception {
		String id = id(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"));
		reject(id, MockTokens.supervisor(), 0, "No");
		contest(id, bearer(), "Yes");
		reject(id, MockTokens.supervisor(), 2, "Still no");
		invalid(callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"), "endsAt", "overlaps_request");
	}

	@Test
	@DisplayName("TC-SCRUM-84-08 the same registration sent twice at once is saved once")
	void registeredAtOnce() throws Exception {
		assertThat(atOnce(() -> callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"),
				() -> callOut("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z"))).containsExactlyInAnyOrder(201, 400);
		assertThat(count()).isEqualTo(1);
	}

	@Test
	@DisplayName("TC-SCRUM-84-09 a supervisor registers their own, is not told about it, does not see it to decide and gets 403 on it")
	void neverTheirOwn() throws Exception {
		String id = id(send("POST", ALL, ALL, MockTokens.supervisor(), body("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z")));

		assertThat(notified(MockTokens.SUPERVISOR_ID)).isEmpty();
		assertThat(notified(otherSupervisor)).containsExactly("EXTRA_HOURS_REQUESTED");
		assertThat(reviews(MockTokens.supervisor()).path("toDecide")).isEmpty();
		assertThat(approve(id, MockTokens.supervisor(), 0).getStatus()).isEqualTo(403);
		assertThat(reject(id, MockTokens.supervisor(), 0, "No").getStatus()).isEqualTo(403);
		assertThat(status(id)).isEqualTo("WAITING");
		json(approve(id, volunteerSupervisor(), 0), 200);
	}

	@Test
	@DisplayName("TC-SCRUM-84-09 with no other supervisor it stays waiting")
	void noOtherSupervisor() throws Exception {
		jdbc.update("UPDATE member SET active = false WHERE id = ?", otherSupervisor);
		String id = id(send("POST", ALL, ALL, MockTokens.supervisor(), body("2026-12-08T00:00:00Z", "2026-12-08T02:00:00Z")));
		assertThat(status(id)).isEqualTo("WAITING");
		assertThat(jdbc.queryForObject("SELECT count(*) FROM notification", Long.class)).isZero();
	}

	private UUID person(String name, String role, String serviceType) {
		UUID id = UUID.randomUUID();
		jdbc.update("INSERT INTO member (id, full_name, access_role, active, service_type) VALUES (?, ?, ?, true, ?)", id,
				name, role, serviceType);
		return id;
	}

	/** The slot of a published shift the member holds. */
	private UUID shift(UUID memberId, String startsAt, String endsAt) {
		UUID publication = UUID.randomUUID();
		UUID slot = UUID.randomUUID();
		Timestamp start = Timestamp.from(Instant.parse(startsAt));
		jdbc.update("INSERT INTO week_publication (id, week, status, requested_by, plan, created_at) "
				+ "VALUES (?, '2026-W50', 'PUBLISHED', ?, '{}', now())", publication, MockTokens.SUPERVISOR_ID);
		jdbc.update("""
				INSERT INTO assignment (id, publication_id, piquete_id, slot_id, member_id, role, starts_at, ends_at, status,
				    evaluation_state, proposed_at, changed_at)
				VALUES (gen_random_uuid(), ?, gen_random_uuid(), ?, ?, 'DRIVER', ?, ?, 'CONFIRMED', 'EVALUATED', ?, ?)
				""", publication, slot, memberId, start, Timestamp.from(Instant.parse(endsAt)), start, start);
		return slot;
	}

	private String bearer() {
		return MockTokens.bearer(professional, "MEMBER");
	}

	private String volunteerSupervisor() {
		return MockTokens.bearer(otherSupervisor, "SUPERVISOR");
	}

	private static String body(String startsAt, String endsAt) {
		return "{\"kind\":\"CALL_OUT\",\"startsAt\":\"%s\",\"endsAt\":%s,\"reason\":\"%s\"}".formatted(startsAt,
				endsAt == null ? null : "\"" + endsAt + "\"", REASON);
	}

	private MockHttpServletResponse callOut(String startsAt, String endsAt) throws Exception {
		return register(body(startsAt, endsAt));
	}

	private MockHttpServletResponse extension(UUID slot) throws Exception {
		return register("{\"kind\":\"EXTENSION\",\"slotId\":\"%s\",\"reason\":\"a\"}".formatted(slot));
	}

	private MockHttpServletResponse register(String body) throws Exception {
		return send("POST", ALL, ALL, bearer(), body);
	}

	private MockHttpServletResponse addEnd(String id, String token, String endsAt) throws Exception {
		return send("POST", ALL + "/{id}/end", ALL + "/" + id + "/end", token, "{\"endsAt\":\"" + endsAt + "\"}");
	}

	private MockHttpServletResponse contest(String id, String token, String comment) throws Exception {
		return send("POST", ALL + "/{id}/contest", ALL + "/" + id + "/contest", token, "{\"comment\":\"" + comment + "\"}");
	}

	private MockHttpServletResponse approve(String id, String token, long version) throws Exception {
		return send("POST", ALL + "/{id}/approve", ALL + "/" + id + "/approve", token, "{\"version\":" + version + "}");
	}

	private MockHttpServletResponse reject(String id, String token, long version, String reason) throws Exception {
		return send("POST", ALL + "/{id}/reject", ALL + "/" + id + "/reject", token,
				"{\"version\":%d,\"reason\":\"%s\"}".formatted(version, reason));
	}

	/** Sends it and checks the answer against the contract. {@code template} is the path as the spec writes it. */
	private MockHttpServletResponse send(String method, String template, String uri, String token, String body)
			throws Exception {
		var request = MockMvcRequestBuilders.request(HttpMethod.valueOf(method), uri);
		if (token != null) {
			request.header(HttpHeaders.AUTHORIZATION, token);
		}
		if (body != null) {
			request.contentType(MediaType.APPLICATION_JSON).content(body);
		}
		MockHttpServletResponse response = mockMvc.perform(request).andReturn().getResponse();
		// MockMvc does not write the body of a 401, 403 or 404 (ApiContractIT checks those on a real server)
		if (!List.of(401, 403, 404).contains(response.getStatus())) {
			assertThat(Contracts.responseErrors(method, template, response.getStatus(), "application/json",
					response.getContentAsString())).as(response.getContentAsString()).isEmpty();
		}
		return response;
	}

	private JsonNode json(MockHttpServletResponse response, int expected) throws Exception {
		assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(expected);
		return objectMapper.readTree(response.getContentAsString());
	}

	private String id(MockHttpServletResponse registered) throws Exception {
		return json(registered, 201).path("id").asString();
	}

	private void invalid(MockHttpServletResponse response, String field, String code) throws Exception {
		JsonNode errors = json(response, 400).path("errors");
		assertThat(errors).hasSize(1);
		assertThat(errors.get(0).path("field").asString()).isEqualTo(field);
		assertThat(errors.get(0).path("code").asString()).isEqualTo(code);
	}

	private void refused(MockHttpServletResponse response, String code) throws Exception {
		assertThat(json(response, 409).path("code").asString()).isEqualTo(code);
	}

	private JsonNode reviews(String token) throws Exception {
		return json(send("GET", REVIEWS, REVIEWS, token, null), 200);
	}

	private String status(String id) {
		return jdbc.queryForObject("SELECT status FROM extra_hours_request WHERE id = ?", String.class, UUID.fromString(id));
	}

	private long count() {
		return jdbc.queryForObject("SELECT count(*) FROM extra_hours_request", Long.class);
	}

	/** The types of the member's notifications, in alphabetical order: the fixed clock gives them all the same time. */
	private List<String> notified(UUID memberId) {
		return jdbc.queryForList("SELECT type FROM notification WHERE member_id = ? ORDER BY type",
				String.class, memberId);
	}

	private interface Call {
		MockHttpServletResponse send() throws Exception;
	}

	private static List<Integer> atOnce(Call... calls) throws Exception {
		CountDownLatch ready = new CountDownLatch(calls.length);
		try (ExecutorService pool = Executors.newFixedThreadPool(calls.length)) {
			List<Future<Integer>> answers = IntStream.range(0, calls.length).mapToObj(i -> pool.submit(() -> {
				ready.countDown();
				ready.await();
				return calls[i].send().getStatus();
			})).toList();
			List<Integer> statuses = new ArrayList<>();
			for (Future<Integer> answer : answers) {
				statuses.add(answer.get(30, TimeUnit.SECONDS));
			}
			return statuses;
		}
	}
}
