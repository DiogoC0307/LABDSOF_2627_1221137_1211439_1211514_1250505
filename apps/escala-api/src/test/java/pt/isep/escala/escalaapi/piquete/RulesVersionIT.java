package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.IsoFields;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/**
 * The version of the eligibility rules with every check (SCRUM-80, RF23): stored with the answer, given to the
 * supervisor with a refusal, kept when the rules change, and never missing (RNF04). The worker is replaced by its
 * answers. Synthetic data only.
 */
class RulesVersionIT extends CoverITSupport {

	private static final String QUEUE = "api.avaliacao-concluida";
	private static final String V3 = "\"REGRAS_V3\"";
	private static final String V4 = "\"REGRAS_V4\"";
	private static final String SWAP_CHECKS = "/api/v1/swaps/{id}/checks";
	private static final String COVER_CHECKS = "/api/v1/cover-requests/{id}/checks";
	private static final String PUBLICATION = "/api/v1/schedule-publications/{id}";
	private static final String CONFIRM = "/api/v1/assignments/{id}/confirm";

	/** Each publication here has its own week, far from the shifts of the other cover tests: it replaces a whole week. */
	private static int weeksAhead = 60;

	@Test
	@DisplayName("TC-SCRUM-80-01 a candidate, an assignment, a swap and a cover check each keep the version of the rules that answered")
	void everyKindOfCheckKeepsTheVersion() throws Exception {
		UUID driver = member("Version Candidate Driver", "DRIVER");
		UUID candidate = candidateCheckOf(driver);
		UUID assignment = assignmentsOf(publish(driver)).get(driver);
		UUID swap = swapChecksOf(acceptedSwap()).values().iterator().next();
		DriverCover cover = aDriverCantCome();
		UUID offer = cover.offers().get(cover.free());

		answered(candidate, "ELIGIBLE", V4);
		answered(assignment, "ELIGIBLE", V4);
		answered(swap, "ELIGIBLE", V4);
		answered(offer, "ELIGIBLE", V4);

		assertThat(Map.of("candidate_check", versionIn("candidate_check", candidate),
				"assignment", versionIn("assignment", assignment),
				"swap_check", versionIn("swap_check", swap),
				"cover_offer", versionIn("cover_offer", offer)))
				.isEqualTo(Map.of("candidate_check", "REGRAS_V4", "assignment", "REGRAS_V4", "swap_check", "REGRAS_V4",
						"cover_offer", "REGRAS_V4"));
	}

	@Test
	@DisplayName("TC-SCRUM-80-01 the same answer delivered twice keeps one record, with one version (RNF05)")
	void theSameAnswerTwiceKeepsOneRecord() throws Exception {
		DriverCover cover = aDriverCantCome();
		UUID offer = cover.offers().get(cover.free());
		UUID eventId = UUID.randomUUID();
		String answer = concluida(eventId, offer, "INELIGIBLE", V4, "RN12");

		send(answer);
		send(answer);
		// The queue has one consumer: when a later answer is applied, both deliveries were read
		answered(cover.offers().get(cover.onDuty()), "ELIGIBLE", V4);

		assertThat(applied(eventId)).isTrue();
		JsonNode checks = read(MockTokens.supervisor(), COVER_CHECKS, cover.coverId(), 200);
		assertThat(checks).hasSize(cover.offers().size());
		assertRefused(checkOf(checks, cover.free()), "REGRAS_V4", "RN12");
	}

	@Test
	@DisplayName("TC-SCRUM-80-02 the supervisor sees a refused assignment with its rule codes and the version, in the publication and when confirming it")
	void aRefusedAssignmentShowsItsRulesAndVersion() throws Exception {
		UUID refused = member("Version Refused Driver", "DRIVER");
		UUID waiting = member("Version Waiting Driver", "DRIVER");
		UUID publication = publish(refused, waiting);
		Map<UUID, UUID> assignments = assignmentsOf(publication);
		answered(assignments.get(refused), "INELIGIBLE", V4, "RN03", "RN12");

		JsonNode confirm = call(post(CONFIRM, assignments.get(refused)), MockTokens.supervisor(), "POST", CONFIRM, 409);
		assertThat(rules(confirm)).containsExactly("RN03", "RN12");
		assertThat(confirm.path("engineVersion").asString()).isEqualTo("REGRAS_V4");
		JsonNode pending = call(post(CONFIRM, assignments.get(waiting)), MockTokens.supervisor(), "POST", CONFIRM, 409);
		assertThat(rules(pending)).isEmpty();
		assertThat(pending.path("engineVersion").isNull()).isTrue();

		answered(assignments.get(waiting), "ELIGIBLE", V4);
		JsonNode blocked = read(MockTokens.supervisor(), PUBLICATION, publication, 200);
		assertThat(blocked.path("status").asString()).isEqualTo("BLOCKED");
		assertThat(blocked.path("conflicts")).hasSize(1);
		JsonNode conflict = blocked.path("conflicts").get(0);
		assertThat(conflict.path("memberId").asString()).isEqualTo(refused.toString());
		assertThat(rules(conflict)).containsExactly("RN03", "RN12");
		assertThat(conflict.path("engineVersion").asString()).isEqualTo("REGRAS_V4");
	}

	@Test
	@DisplayName("TC-SCRUM-80-02 the supervisor opens the checks of a refused swap with the rule codes and the version; other roles get 403")
	void aRefusedSwapShowsItsRulesAndVersion() throws Exception {
		UUID swap = acceptedSwap();
		Map<UUID, UUID> checks = swapChecksOf(swap);
		UUID refused = checks.keySet().iterator().next();
		answered(checks.get(refused), "INELIGIBLE", V4, "RN05");

		JsonNode opened = read(MockTokens.supervisor(), SWAP_CHECKS, swap, 200);
		assertThat(opened).hasSize(2);
		assertRefused(checkOf(opened, refused), "REGRAS_V4", "RN05");
		UUID other = checks.keySet().stream().filter(member -> !member.equals(refused)).findFirst().orElseThrow();
		assertPending(checkOf(opened, other));

		assertOnlyForTheSupervisor(SWAP_CHECKS, swap, refused);
	}

	@Test
	@DisplayName("TC-SCRUM-80-02 the supervisor opens the checks of a cover with the rule codes and the version; other roles get 403")
	void aRefusedCoverShowsItsRulesAndVersion() throws Exception {
		DriverCover cover = aDriverCantCome();
		answered(cover.offers().get(cover.away()), "INELIGIBLE", V4, "RN06");
		answered(cover.offers().get(cover.onDuty()), "FAILED", V4);

		JsonNode opened = read(MockTokens.supervisor(), COVER_CHECKS, cover.coverId(), 200);
		assertRefused(checkOf(opened, cover.away()), "REGRAS_V4", "RN06");
		assertPending(checkOf(opened, cover.free()));
		// No rule ran, so there is no version to show
		JsonNode notChecked = checkOf(opened, cover.onDuty());
		assertThat(notChecked.path("result").asString()).isEqualTo("NOT_CHECKED");
		assertThat(notChecked.path("engineVersion").isNull()).isTrue();

		assertOnlyForTheSupervisor(COVER_CHECKS, cover.coverId(), cover.away());
	}

	@Test
	@DisplayName("TC-SCRUM-80-03 when the rules change, an older check keeps the version it had")
	void anOlderCheckKeepsItsVersion() throws Exception {
		DriverCover cover = aDriverCantCome();
		answered(cover.offers().get(cover.away()), "INELIGIBLE", V3, "RN06");
		answered(cover.offers().get(cover.onDuty()), "INELIGIBLE", V4, "RN05");

		JsonNode checks = read(MockTokens.supervisor(), COVER_CHECKS, cover.coverId(), 200);
		assertRefused(checkOf(checks, cover.away()), "REGRAS_V3", "RN06");
		assertRefused(checkOf(checks, cover.onDuty()), "REGRAS_V4", "RN05");
	}

	@ParameterizedTest(name = "engineVersion: {0}")
	@ValueSource(strings = {"missing", "\"\"", "\" \"", "null", "4"})
	@DisplayName("TC-SCRUM-80-04 an answer without a version of the rules goes to the DLQ and nothing is confirmed (RNF04)")
	void anAnswerWithoutAVersionConfirmsNothing(String version) throws Exception {
		UUID driver = member("Version Missing Driver", "DRIVER");
		UUID publication = publish(driver);
		UUID assignment = assignmentsOf(publication).get(driver);
		UUID swap = acceptedSwap();
		UUID swapCheck = swapChecksOf(swap).values().iterator().next();
		DriverCover cover = aDriverCantCome();
		UUID offer = cover.offers().get(cover.free());

		for (UUID check : List.of(assignment, swapCheck, offer)) {
			UUID eventId = UUID.randomUUID();
			String answer = concluida(eventId, check, "ELIGIBLE", version);
			send(answer);
			// The broker is shared with the other cover tests: another dead letter, if any, is skipped
			await().atMost(Duration.ofSeconds(10)).until(() -> {
				Message dead = rabbitTemplate.receive(QUEUE + ".dlq", 200);
				return dead != null && answer.equals(new String(dead.getBody(), StandardCharsets.UTF_8));
			});
			assertThat(applied(eventId)).isFalse();
		}

		JsonNode week = read(MockTokens.supervisor(), PUBLICATION, publication, 200);
		assertThat(week.path("status").asString()).isEqualTo("CHECKING");
		assertThat(call(post(CONFIRM, assignment), MockTokens.supervisor(), "POST", CONFIRM, 409).path("message").asString())
				.isEqualTo("Check pending");
		read(MockTokens.supervisor(), SWAP_CHECKS, swap, 200).forEach(RulesVersionIT::assertPending);
		assertThat(jdbc.queryForObject("SELECT status FROM swap_request WHERE id = ?", String.class, swap)).isEqualTo("PENDING");
		assertThat(offerStatus(offer)).isEqualTo("CHECKING");
		assertThat(notified(cover.free(), "MEMBER", cover.coverId())).isEmpty();
	}

	private UUID candidateCheckOf(UUID memberId) throws Exception {
		String body = """
				{"startsAt":"%s","endsAt":"%s","role":"DRIVER","otherShifts":[]}""".formatted(SATURDAY_20, SUNDAY_08);
		JsonNode request = call(post("/api/v1/candidate-checks").contentType(MediaType.APPLICATION_JSON).content(body),
				MockTokens.supervisor(), "POST", "/api/v1/candidate-checks", 202);
		return jdbc.queryForObject("SELECT id FROM candidate_check WHERE request_id = ? AND member_id = ?", UUID.class,
				UUID.fromString(request.path("id").asString()), memberId);
	}

	/** One Wednesday shift with these drivers on it, sent to be published: each has a check waiting for its answer. */
	private UUID publish(UUID... drivers) throws Exception {
		LocalDate day = LocalDate.now(LISBON).plusWeeks(weeksAhead++).with(DayOfWeek.WEDNESDAY);
		String week = "%d-W%02d".formatted(day.get(IsoFields.WEEK_BASED_YEAR), day.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		String assigned = Arrays.stream(drivers).map("{\"role\":\"DRIVER\",\"memberId\":\"%s\"}"::formatted)
				.collect(Collectors.joining(","));
		String body = """
				{"week":"%s","shifts":[{"key":"wed","id":null,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s",
				 "crew":[{"role":"CREW_CHIEF","count":0},{"role":"DRIVER","count":%d},{"role":"CREW_MEMBER","count":0}],
				 "assigned":[%s]}]}
				""".formatted(week, day, day.atTime(LocalTime.of(8, 0)).atZone(LISBON).toOffsetDateTime(),
				day.atTime(LocalTime.of(20, 0)).atZone(LISBON).toOffsetDateTime(), drivers.length, assigned);
		JsonNode publication = call(post("/api/v1/schedule-publications").contentType(MediaType.APPLICATION_JSON).content(body),
				MockTokens.supervisor(), "POST", "/api/v1/schedule-publications", 202);
		return UUID.fromString(publication.path("id").asString());
	}

	private Map<UUID, UUID> assignmentsOf(UUID publicationId) {
		return byMember("SELECT id, member_id FROM assignment WHERE publication_id = ?", publicationId);
	}

	/** A swap the colleague accepted: each of the two members has a check waiting for its answer. */
	private UUID acceptedSwap() throws Exception {
		UUID asker = member("Version Swap Asker", "DRIVER");
		UUID colleague = member("Version Swap Colleague", "DRIVER");
		Instant start = SATURDAY_20.minus(Duration.ofDays(3));
		Slot own = shift(SlotRole.DRIVER, SATURDAY_20, SUNDAY_08);
		Slot theirs = shift(SlotRole.DRIVER, start, start.plus(Duration.ofHours(12)));
		holds(own, asker, SATURDAY_20, SUNDAY_08);
		holds(theirs, colleague, start, start.plus(Duration.ofHours(12)));
		String body = "{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(own.getId(), theirs.getId());
		JsonNode swap = call(post("/api/v1/swaps").contentType(MediaType.APPLICATION_JSON).content(body),
				MockTokens.bearer(asker, "MEMBER"), "POST", "/api/v1/swaps", 201);
		UUID id = UUID.fromString(swap.path("id").asString());
		assertThat(read(MockTokens.supervisor(), SWAP_CHECKS, id, 200)).isEmpty();
		call(post("/api/v1/swaps/{id}/accept", id), MockTokens.bearer(colleague, "MEMBER"), "POST",
				"/api/v1/swaps/{id}/accept", 202);
		return id;
	}

	private Map<UUID, UUID> swapChecksOf(UUID swapId) {
		return byMember("SELECT id, member_id FROM swap_check WHERE swap_request_id = ?", swapId);
	}

	private Map<UUID, UUID> byMember(String sql, UUID id) {
		Map<UUID, UUID> found = new HashMap<>();
		jdbc.query(sql, row -> {
			found.put(row.getObject("member_id", UUID.class), row.getObject("id", UUID.class));
		}, id);
		return found;
	}

	private String versionIn(String table, UUID id) {
		return jdbc.queryForObject("SELECT engine_version FROM " + table + " WHERE id = ?", String.class, id);
	}

	/** The worker's answer, through the broker, once escala-api applied it. {@code version} is JSON, or "missing". */
	private void answered(UUID checkId, String result, String version, String... rules) {
		UUID eventId = UUID.randomUUID();
		send(concluida(eventId, checkId, result, version, rules));
		await().atMost(Duration.ofSeconds(15)).until(() -> applied(eventId));
	}

	private boolean applied(UUID eventId) {
		return jdbc.queryForObject("SELECT count(*) FROM processed_event WHERE event_id = ?", Integer.class, eventId) == 1;
	}

	private static String concluida(UUID eventId, UUID checkId, String result, String version, String... rules) {
		String violated = Arrays.stream(rules).map(code -> "\"" + code + "\"").collect(Collectors.joining(","));
		return """
				{"eventId":"%s","type":"AvaliacaoConcluida","schemaVersion":1,"occurredAt":"%s","traceId":"%s",
				 "requestEventId":"%s","assignmentId":"%s","result":"%s","violatedRules":[%s]%s}
				""".formatted(eventId, Instant.now(), UUID.randomUUID(), UUID.randomUUID(), checkId, result, violated,
				"missing".equals(version) ? "" : ",\"engineVersion\":" + version);
	}

	private void send(String body) {
		MessageProperties properties = new MessageProperties();
		properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
		rabbitTemplate.send("escala.events", "avaliacao.concluida",
				new Message(body.getBytes(StandardCharsets.UTF_8), properties));
	}

	private JsonNode read(String token, String template, UUID id, int status) throws Exception {
		return call(get(template, id), token, "GET", template, status);
	}

	// The answer, checked against the status and against contracts/openapi.yaml
	private JsonNode call(MockHttpServletRequestBuilder request, String token, String method, String template, int status)
			throws Exception {
		var response = mockMvc.perform(request.header(HttpHeaders.AUTHORIZATION, token)).andReturn().getResponse();
		assertThat(response.getStatus()).as(method + " " + template + " " + response.getContentAsString()).isEqualTo(status);
		String body = response.getContentAsString();
		if (body.isEmpty()) {
			return objectMapper.nullNode();
		}
		assertThat(Contracts.responseErrors(method, template, status, "application/json", body)).isEmpty();
		return objectMapper.readTree(body);
	}

	private void assertOnlyForTheSupervisor(String template, UUID id, UUID checkedMember) throws Exception {
		read(MockTokens.bearer(checkedMember, "MEMBER"), template, id, 403);
		read(MockTokens.admin(), template, id, 403);
		var unknown = mockMvc.perform(get(template, UUID.randomUUID())
				.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor())).andReturn().getResponse();
		assertThat(unknown.getStatus()).isEqualTo(404);
	}

	private static JsonNode checkOf(JsonNode checks, UUID memberId) {
		for (JsonNode check : checks) {
			if (memberId.toString().equals(check.path("memberId").asString())) {
				return check;
			}
		}
		throw new AssertionError("no check for the member");
	}

	private static void assertRefused(JsonNode check, String version, String... rules) {
		assertThat(check.path("result").asString()).isEqualTo("INELIGIBLE");
		assertThat(rules(check)).containsExactly(rules);
		assertThat(check.path("engineVersion").asString()).isEqualTo(version);
		assertThat(check.path("evaluatedAt").isNull()).isFalse();
	}

	private static void assertPending(JsonNode check) {
		assertThat(check.path("result").asString()).isEqualTo("PENDING");
		assertThat(rules(check)).isEmpty();
		assertThat(check.path("engineVersion").isNull()).isTrue();
	}

	private static List<String> rules(JsonNode body) {
		assertThat(body.path("rules").isArray()).isTrue();
		return body.path("rules").valueStream().map(JsonNode::asString).toList();
	}
}
