package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import io.micrometer.core.instrument.MeterRegistry;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/** SCRUM-86, ADR 0023: a supervisor assigns someone directly to a slot nobody covered. Synthetic data only. */
@ExtendWith(OutputCaptureExtension.class)
class DirectAssignmentIT extends CoverITSupport {

	private static final String REASON = "Only driver near the station";
	private static final String PATH = "/api/v1/cover-requests/{id}";
	private static final String SETTINGS = "/api/v1/corps-settings";

	@Autowired
	MeterRegistry registry;

	@AfterEach
	void whatTheOtherTestsExpect() throws Exception {
		settings("false", "0");
		jdbc.update("UPDATE member SET access_role = 'MEMBER' WHERE access_role = 'SUPERVISOR' AND id <> ?",
				MockTokens.SUPERVISOR_ID);
	}

	// ---- AC1: the alert, and the wait before it ----

	@Test
	@DisplayName("TC-SCRUM-86-01 with a wait, the supervisor is alerted that nobody can cover only after it")
	void theAlertWaits() throws Exception {
		assertThat(settings("false", "120").getStatus()).isEqualTo(200);
		DriverCover cover = nobodyLeft();
		await().atMost(Duration.ofSeconds(10)).until(() -> coverOf(cover.slot()).get("nobody_left_since") != null);
		covers.checkDeadlines();
		assertThat(coverOf(cover.slot())).containsEntry("escalation", null);
		assertThat(direct(cover.coverId(), supervisor()).getStatus()).isEqualTo(409);

		// 120 min would end after the 30 min of a cover nobody accepts: the alert comes then, for the same reason
		jdbc.update("UPDATE cover_request SET opened_at = opened_at - interval '31 minutes' WHERE id = ?", cover.coverId());
		alerted(cover);
		assertThat(coverOf(cover.slot())).containsEntry("escalation", "NO_CANDIDATES");
	}

	@Test
	@DisplayName("TC-SCRUM-86-01 someone who can cover again within the wait is asked, and the wait starts over")
	void theWaitStartsOver() throws Exception {
		settings("false", "20");
		DriverCover cover = nobodyLeft();
		await().atMost(Duration.ofSeconds(10)).until(() -> coverOf(cover.slot()).get("nobody_left_since") != null);

		jdbc.update("UPDATE cover_offer SET status = 'OFFERED' WHERE id = ?", cover.offers().get(cover.free()));
		await().atMost(Duration.ofSeconds(10)).until(() -> coverOf(cover.slot()).get("nobody_left_since") == null);
		assertThat(coverOf(cover.slot())).containsEntry("escalation", null);
	}

	@ParameterizedTest(name = "{0}")
	@CsvSource({ "0, 200, ", "120, 200, ", "121, 400, too_large", "-1, 400, too_small", "1.5, 400, invalid" })
	@DisplayName("TC-SCRUM-86-01 the wait is a whole number of minutes from 0 to 120")
	void theWaitIsFrom0To120(String wait, int status, String code) throws Exception {
		MockHttpServletResponse answer = settings("false", wait);

		assertThat(answer.getStatus()).isEqualTo(status);
		assertThat(Contracts.responseErrors("PUT", SETTINGS, status, "application/json", answer.getContentAsString()))
				.isEmpty();
		JsonNode body = objectMapper.readTree(answer.getContentAsString());
		if (code == null) {
			assertThat(body.path("coverAlertWaitMinutes").asInt()).isEqualTo(Integer.parseInt(wait));
		} else {
			assertThat(body.path("errors").get(0).path("field").asString()).isEqualTo("coverAlertWaitMinutes");
			assertThat(body.path("errors").get(0).path("code").asString()).isEqualTo(code);
		}
	}

	@Test
	@DisplayName("TC-SCRUM-86-01 left out of the settings sent, the wait stays")
	void theWaitLeftOutStays() throws Exception {
		settings("false", "45");
		JsonNode body = objectMapper.readTree(send(put(SETTINGS), MockTokens.admin(), "{\"approvalRequired\":false}")
				.getContentAsString());
		assertThat(body.path("coverAlertWaitMinutes").asInt()).isEqualTo(45);
	}

	@Test
	@DisplayName("TC-SCRUM-86-01 a wait that changes is in the history of the settings")
	void theWaitIsInTheHistory() throws Exception {
		settings("false", "10");
		settings("false", "25");
		JsonNode newest = objectMapper.readTree(send(get(SETTINGS + "/history"), MockTokens.admin(), "")
				.getContentAsString()).get(0);
		assertThat(newest.path("setting").asString()).isEqualTo("COVER_ALERT_WAIT_MINUTES");
		assertThat(newest.path("oldValue").asString()).isEqualTo("10");
		assertThat(newest.path("newValue").asString()).isEqualTo("25");
	}

	// ---- AC2: a member who passes every rule ----

	@Test
	@DisplayName("TC-SCRUM-86-02 the supervisor assigns a member who passes every rule: the slot is theirs, it is recorded as exceptional, and everyone is told")
	void assignsAnEligibleMember(CapturedOutput logs) throws Exception {
		settings("true", "0"); // No second approval, although the corps requires one for covers
		DriverCover cover = aDriverCantCome();
		answer(cover.offers().get(cover.onDuty()), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10))
				.until(() -> "OFFERED".equals(offerStatus(cover.offers().get(cover.onDuty()))));
		jdbc.update("UPDATE cover_request SET opened_at = opened_at - interval '31 minutes' WHERE id = ?", cover.coverId());
		alerted(cover);
		assertThat(shown(cover, supervisor()).path("alertedCoverRequestId").asString()).isEqualTo(cover.coverId().toString());
		assertThat(shown(cover, MockTokens.member()).has("alertedCoverRequestId")).isFalse();
		double before = registry.counter("escala.assignments.exceptional").count();

		UUID check = checked(cover, cover.free(), "ELIGIBLE");
		MockHttpServletResponse assigned = assign(cover, supervisor(), cover.free(), check, REASON);

		assertThat(assigned.getStatus()).isEqualTo(200);
		assertThat(Contracts.responseErrors("POST", PATH + "/assign", 200, "application/json",
				assigned.getContentAsString())).isEmpty();
		assertThat(coverOf(cover.slot())).containsEntry("status", "FILLED").containsEntry("filled_by_member_id", cover.free());
		assertThat(code(send(post(PATH + "/accept", cover.coverId()), bearer(cover.onDuty()), "")))
				.as("an open offer can no longer be accepted").isEqualTo("already_filled");
		assertThat(record(cover)).containsEntry("member_id", cover.free()).containsEntry("overridden_rules", "")
				.containsEntry("reason", REASON).containsEntry("assigned_by", MockTokens.SUPERVISOR_ID)
				.containsEntry("engine_version", "REGRAS_V1");
		assertThat(registry.counter("escala.assignments.exceptional").count()).isEqualTo(before + 1);
		JsonNode told = notified(cover.free(), "MEMBER", cover.coverId()).getFirst();
		assertThat(told.path("type").asString()).isEqualTo("COVER_ASSIGNED");
		assertThat(told.path("note").asString()).isEqualTo(REASON);
		assertThat(notified(cover.onDuty(), "MEMBER", cover.coverId()).getFirst().path("type").asString())
				.isEqualTo("COVER_FILLED");
		assertThat(notified(cover.onDuty(), "MEMBER", cover.coverId()).getFirst().has("note")).isFalse();
		assertThat(logs.getAll()).contains("cover assigned directly").doesNotContain(REASON);

		// Sent twice: the same answer, and nothing else happens
		assertThat(assign(cover, supervisor(), cover.free(), check, REASON).getContentAsString())
				.isEqualTo(assigned.getContentAsString());
		assertThat(registry.counter("escala.assignments.exceptional").count()).isEqualTo(before + 1);
	}

	@Test
	@DisplayName("TC-SCRUM-86-02 the label and the reason are for supervisors and the member assigned; after a swap nobody has them")
	void onlyTheyReadTheReason() throws Exception {
		DriverCover cover = alerted(nobodyLeft());
		assign(cover, supervisor(), cover.free(), checked(cover, cover.free(), "ELIGIBLE"), REASON);

		assertThat(shown(cover, supervisor()).path("exceptionalReason").asString()).isEqualTo(REASON);
		assertThat(shown(cover, bearer(cover.free())).path("exceptionalReason").asString()).isEqualTo(REASON);
		assertThat(shown(cover, bearer(cover.onDuty())).has("exceptionalReason")).isFalse();
		assertThat(shown(cover, MockTokens.admin()).has("exceptionalReason")).isFalse();

		jdbc.update("UPDATE assignment SET member_id = ? WHERE slot_id = ? AND member_id = ? AND status = 'CONFIRMED'",
				cover.onDuty(), cover.slot().getId(), cover.free()); // As a swap does
		assertThat(shown(cover, supervisor()).has("exceptionalReason")).isFalse();
		assertThat(shown(cover, bearer(cover.onDuty())).has("exceptionalReason")).isFalse();
		assertThat(record(cover)).containsEntry("member_id", cover.free());
	}

	// ---- AC3 and AC5: the rules ----

	@Test
	@DisplayName("TC-SCRUM-86-03 a member who only said they can't come is assigned once the override is confirmed, and it is recorded")
	void overridesWithAConfirmation() throws Exception {
		DriverCover cover = alerted(nobodyLeft());
		direct(cover.coverId(), supervisor());
		UUID check = checkOf(cover, cover.away());
		answer(check, "INELIGIBLE", List.of("RN06", "RN12"), List.of("RN06", "RN12"));
		result(check, "OVERRIDABLE", cover);

		MockHttpServletResponse refused = assign(cover, supervisor(), cover.away(), check, REASON);
		assertThat(refused.getStatus()).isEqualTo(400);
		assertThat(refused.getContentAsString()).contains("overrideConfirmed", "required");
		assertThat(coverOf(cover.slot())).containsEntry("status", "OPEN");

		assertThat(send(post(PATH + "/assign", cover.coverId()), supervisor(),
				body(cover.away(), check, true, REASON)).getStatus()).isEqualTo(200);
		assertThat(record(cover)).containsEntry("overridden_rules", "RN06,RN12").containsEntry("member_id", cover.away());
		assertThat(notified(cover.away(), "MEMBER", cover.coverId()).getFirst().path("note").asString()).isEqualTo(REASON);
	}

	@Test
	@DisplayName("TC-SCRUM-86-05 a member refused by another rule, not checked yet or not checked at all can't be assigned, even confirmed and with a reason")
	void refusesTheOthers() throws Exception {
		DriverCover cover = alerted(nobodyLeft());
		direct(cover.coverId(), supervisor());
		UUID busy = checkOf(cover, cover.onDuty());
		assertThat(code(assign(cover, supervisor(), cover.onDuty(), busy, REASON))).isEqualTo("not_checked");

		answer(busy, "INELIGIBLE", List.of("RN05", "RN06"), List.of());
		result(busy, "INELIGIBLE", cover);
		MockHttpServletResponse refused = send(post(PATH + "/assign", cover.coverId()), supervisor(),
				body(cover.onDuty(), busy, true, REASON));
		assertThat(code(refused)).isEqualTo("not_eligible");
		assertThat(Contracts.responseErrors("POST", PATH + "/assign", 409, "application/json",
				refused.getContentAsString())).isEmpty();

		UUID failed = checkOf(cover, cover.free());
		answer(failed, "FAILED");
		result(failed, "NOT_CHECKED", cover);
		assertThat(code(assign(cover, supervisor(), cover.free(), failed, REASON))).isEqualTo("not_checked");
		// That asked again, and the check can now be answered
		answer(failed, "ELIGIBLE");
		result(failed, "ELIGIBLE", cover);
		assertThat(coverOf(cover.slot())).containsEntry("status", "OPEN");
	}

	@Test
	@DisplayName("TC-SCRUM-86-04 the approved extra hours of the week go with the check")
	void sendsTheApprovedExtraHours() throws Exception {
		DriverCover cover = alerted(nobodyLeft());
		Instant from = SATURDAY_20.minus(Duration.ofDays(2));
		for (boolean approved : List.of(true, false)) {
			jdbc.update("INSERT INTO extra_hours_request (id, member_id, kind, starts_at, ends_at, reason, status, created_at, "
					+ "submitted_at) VALUES (?, ?, 'CALL_OUT', ?::timestamptz, ?::timestamptz, 'Fire', 'WAITING', now(), now())",
					UUID.randomUUID(), cover.free(), from.toString(), from.plus(Duration.ofHours(4)).toString());
			if (approved) {
				jdbc.update("UPDATE extra_hours_request SET status = 'APPROVED', decided_at = now(), decided_by = ? "
						+ "WHERE member_id = ?", MockTokens.SUPERVISOR_ID, cover.free());
			}
			from = from.plus(Duration.ofHours(5));
		}
		direct(cover.coverId(), supervisor());

		String asked = pedidoOf(checkOf(cover, cover.free()));
		assertThat(Contracts.eventErrors("avaliacao-pedida.schema.json", asked)).isEmpty();
		JsonNode approved = objectMapper.readTree(asked).path("candidate").path("approvedExtraHours");
		assertThat(approved).hasSize(1);
		assertThat(approved.get(0).path("monday").asString()).isEqualTo(SATURDAY.minusDays(5).toString());
		assertThat(approved.get(0).path("minutes").asInt()).isEqualTo(240);
	}

	// ---- AC6 and who may ----

	@Test
	@DisplayName("TC-SCRUM-86-06 without a reason, or with one too long, it is 400 and nothing is assigned")
	void refusesWithoutAReason() throws Exception {
		DriverCover cover = alerted(nobodyLeft());
		UUID check = checked(cover, cover.free(), "ELIGIBLE");

		for (String reason : List.of("", "   ", "a".repeat(501))) {
			MockHttpServletResponse refused = assign(cover, supervisor(), cover.free(), check, reason);
			assertThat(refused.getStatus()).isEqualTo(400);
			assertThat(refused.getContentAsString()).contains("\"reason\"");
		}
		assertThat(send(post(PATH + "/assign", cover.coverId()), supervisor(), "{\"reason\":\"Near\"}").getContentAsString())
				.contains("memberId", "checkId");
		assertThat(coverOf(cover.slot())).containsEntry("status", "OPEN");
		assertThat(jdbc.queryForList("SELECT id FROM exceptional_assignment WHERE cover_request_id = ?", cover.coverId()))
				.isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-86-02 a supervisor never assigns themself, and neither they nor the member who left the slot are listed")
	void neverThemself() throws Exception {
		DriverCover cover = alerted(nobodyLeft());
		String themself = MockTokens.bearer(cover.free(), "SUPERVISOR");
		jdbc.update("UPDATE member SET access_role = 'SUPERVISOR' WHERE id = ?", cover.free());

		JsonNode listed = objectMapper.readTree(direct(cover.coverId(), themself).getContentAsString());
		List<String> ids = new ArrayList<>();
		listed.path("candidates").forEach(each -> ids.add(each.path("memberId").asString()));
		assertThat(ids).contains(cover.away().toString(), cover.onDuty().toString())
				.doesNotContain(cover.free().toString(), cover.vacated().toString(), cover.notADriver().toString());

		assertThat(assign(cover, themself, cover.free(), checkOf(cover, cover.free()), REASON).getStatus()).isEqualTo(403);
	}

	@Test
	@DisplayName("TC-SCRUM-86-02 before the alert nobody is checked nor assigned")
	void notBeforeTheAlert() throws Exception {
		DriverCover cover = aDriverCantCome();

		assertThat(code(direct(cover.coverId(), supervisor()))).isEqualTo("not_alerted");
		assertThat(code(assign(cover, supervisor(), cover.free(), UUID.randomUUID(), REASON))).isEqualTo("not_alerted");
		assertThat(direct(UUID.randomUUID(), supervisor()).getStatus()).isEqualTo(404);
	}

	// ---- What changes in the meantime ----

	@Test
	@DisplayName("TC-SCRUM-86-02 the member said they can't come after the check: nothing is assigned, and they are checked again")
	void aCheckOutOfDateIsMadeAgain() throws Exception {
		DriverCover cover = alerted(nobodyLeft());
		UUID old = checked(cover, cover.free(), "ELIGIBLE");
		assertThat(direct(cover.coverId(), supervisor()).getStatus()).isEqualTo(202);
		assertThat(checkOf(cover, cover.free())).as("the same facts are not asked again").isEqualTo(old);
		unavailable(cover.free(), SATURDAY_20, SUNDAY_08);

		assertThat(code(assign(cover, supervisor(), cover.free(), old, REASON))).isEqualTo("check_outdated");
		UUID again = checkOf(cover, cover.free());
		assertThat(again).isNotEqualTo(old);
		assertThat(pedidoOf(again)).contains(SATURDAY_20.toString());
		assertThat(coverOf(cover.slot())).containsEntry("status", "OPEN");
	}

	@Test
	@DisplayName("TC-SCRUM-86-02 two supervisors at once: one assigns, and the other is told that the place is taken")
	void twoSupervisorsAtOnce() throws Exception {
		DriverCover cover = alerted(nobodyLeft());
		UUID other = member("Direct Second Supervisor", "CREW_MEMBER");
		jdbc.update("UPDATE member SET access_role = 'SUPERVISOR' WHERE id = ?", other);
		UUID free = checked(cover, cover.free(), "ELIGIBLE");
		UUID onDuty = checked(cover, cover.onDuty(), "ELIGIBLE");

		List<MockHttpServletResponse> answers = atOnce(
				() -> assign(cover, supervisor(), cover.free(), free, REASON),
				() -> assign(cover, MockTokens.bearer(other, "SUPERVISOR"), cover.onDuty(), onDuty, REASON));

		onlyOneWon(cover, answers);
	}

	@Test
	@DisplayName("TC-SCRUM-86-02 a member accepts at the same moment: only one of the two has the slot")
	void aMemberAcceptsAtTheSameMoment() throws Exception {
		DriverCover cover = aDriverCantCome();
		answer(cover.offers().get(cover.onDuty()), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10))
				.until(() -> "OFFERED".equals(offerStatus(cover.offers().get(cover.onDuty()))));
		jdbc.update("UPDATE cover_request SET opened_at = opened_at - interval '31 minutes' WHERE id = ?", cover.coverId());
		alerted(cover);
		UUID check = checked(cover, cover.free(), "ELIGIBLE");

		List<MockHttpServletResponse> answers = atOnce(
				() -> assign(cover, supervisor(), cover.free(), check, REASON),
				() -> send(post(PATH + "/accept", cover.coverId()), bearer(cover.onDuty()), ""));

		onlyOneWon(cover, answers);
	}

	private void onlyOneWon(DriverCover cover, List<MockHttpServletResponse> answers) throws Exception {
		assertThat(answers).extracting(MockHttpServletResponse::getStatus).containsExactlyInAnyOrder(200, 409);
		MockHttpServletResponse refused = answers.stream().filter(each -> each.getStatus() == 409).findFirst().orElseThrow();
		assertThat(code(refused)).isEqualTo("already_filled");
		assertThat(jdbc.queryForObject("SELECT count(*) FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'",
				Integer.class, cover.slot().getId())).isEqualTo(1);
	}

	private static List<MockHttpServletResponse> atOnce(Callable<MockHttpServletResponse> one,
			Callable<MockHttpServletResponse> other) throws Exception {
		CountDownLatch go = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			List<Future<MockHttpServletResponse>> sent = new ArrayList<>();
			for (Callable<MockHttpServletResponse> call : List.of(one, other)) {
				sent.add(pool.submit(() -> {
					go.await();
					return call.call();
				}));
			}
			go.countDown();
			return List.of(sent.get(0).get(20, TimeUnit.SECONDS), sent.get(1).get(20, TimeUnit.SECONDS));
		} finally {
			pool.shutdownNow();
		}
	}

	// ---- The cover ----

	/** A cover that the rules refuse to every driver, those of the other tests too. */
	private DriverCover nobodyLeft() throws Exception {
		DriverCover cover = aDriverCantCome();
		cover.offers().values().forEach(offer -> answer(offer, "INELIGIBLE", "RN05"));
		return cover;
	}

	private DriverCover alerted(DriverCover cover) {
		await().atMost(Duration.ofSeconds(10)).until(() -> coverOf(cover.slot()).get("escalation") != null);
		return cover;
	}

	private Map<String, Object> record(DriverCover cover) {
		return jdbc.queryForMap("SELECT * FROM exceptional_assignment WHERE cover_request_id = ?", cover.coverId());
	}

	private JsonNode shown(DriverCover cover, String token) throws Exception {
		UUID shift = (UUID) coverOf(cover.slot()).get("piquete_id");
		return objectMapper.readTree(send(get("/api/v1/piquetes/" + shift), token, "").getContentAsString())
				.path("slots").get(0);
	}

	// ---- The checks ----

	private MockHttpServletResponse direct(UUID coverId, String token) throws Exception {
		MockHttpServletResponse started = send(post(PATH + "/direct-checks", coverId), token, "");
		assertThat(Contracts.responseErrors("POST", PATH + "/direct-checks", started.getStatus(), "application/json",
				started.getContentAsString())).isEmpty();
		return started;
	}

	private UUID checkOf(DriverCover cover, UUID memberId) {
		return jdbc.queryForObject("SELECT id FROM direct_check WHERE cover_request_id = ? AND member_id = ?", UUID.class,
				cover.coverId(), memberId);
	}

	private UUID checked(DriverCover cover, UUID memberId, String result) throws Exception {
		direct(cover.coverId(), supervisor());
		UUID check = checkOf(cover, memberId);
		answer(check, result);
		result(check, result, cover);
		return check;
	}

	private void result(UUID check, String expected, DriverCover cover) {
		await().atMost(Duration.ofSeconds(10)).until(() -> {
			String body = send(get(PATH + "/direct-checks", cover.coverId()), supervisor(), "").getContentAsString();
			assertThat(Contracts.responseErrors("GET", PATH + "/direct-checks", 200, "application/json", body)).isEmpty();
			for (JsonNode each : objectMapper.readTree(body).path("candidates")) {
				if (check.toString().equals(each.path("checkId").asString())) {
					return expected.equals(each.path("result").asString());
				}
			}
			return false;
		});
	}

	// ---- Requests ----

	private static String supervisor() {
		return MockTokens.supervisor();
	}

	private static String bearer(UUID memberId) {
		return MockTokens.bearer(memberId, "MEMBER");
	}

	private String body(UUID memberId, UUID checkId, boolean confirmed, String reason) {
		return objectMapper.writeValueAsString(Map.of("memberId", memberId, "checkId", checkId, "overrideConfirmed",
				confirmed, "reason", reason));
	}

	private MockHttpServletResponse assign(DriverCover cover, String token, UUID memberId, UUID checkId, String reason)
			throws Exception {
		return send(post(PATH + "/assign", cover.coverId()), token, body(memberId, checkId, false, reason));
	}

	private MockHttpServletResponse settings(String approval, String wait) throws Exception {
		return send(put(SETTINGS), MockTokens.admin(),
				"{\"approvalRequired\":%s,\"coverAlertWaitMinutes\":%s}".formatted(approval, wait));
	}

	private MockHttpServletResponse send(MockHttpServletRequestBuilder request, String token, String body) throws Exception {
		return mockMvc.perform(request.header(HttpHeaders.AUTHORIZATION, token).contentType(MediaType.APPLICATION_JSON)
				.content(body)).andReturn().getResponse();
	}

	private String code(MockHttpServletResponse response) throws Exception {
		assertThat(response.getStatus()).isEqualTo(409);
		return objectMapper.readTree(response.getContentAsString()).path("code").asString();
	}
}
