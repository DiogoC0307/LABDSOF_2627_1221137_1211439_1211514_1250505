package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.IsoFields;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/**
 * SCRUM-206: Ana drives on Wednesday and asks Bruno, who drives on Thursday, to swap. While the swap waits, the
 * supervisor publishes the week with one of the two shifts changed or deleted: the swap ends, and those waiting for it
 * are told why. The worker is replaced by its answers. Synthetic data only.
 */
class PublicationEndsSwapIT extends CoverITSupport {

	private static final Logger log = LoggerFactory.getLogger(PublicationEndsSwapIT.class);

	/** Almost six years ahead: the other tests on this database publish weeks before that. */
	private static final AtomicInteger NEXT_WEEK = new AtomicInteger(310);

	/** How many times each race is run: -Dswap.race.rounds=200 for a longer one. */
	private static final int ROUNDS = Integer.getInteger("swap.race.rounds", 20);

	private static final String ENGINE = "REGRAS_V6";

	private static final String REASON = "One of the two shifts changed, so the swap did not go ahead.";

	@Autowired
	WeekPublicationService publications;

	@Autowired
	SwapChecks swapChecks;

	private final ScheduledExecutorService pool = Executors.newScheduledThreadPool(2);
	private String week;
	private LocalDate wednesday;
	private LocalDate thursday;
	private LocalDate friday;
	private UUID ana;
	private UUID bruno;
	private UUID carla;
	private UUID diana;
	private UUID crew;

	/** Published through the API: Ana drives on Wednesday, Bruno on Thursday and Diana on Friday, with a crew member. */
	@BeforeEach
	void aPublishedWeek() throws Exception {
		LocalDate monday = LocalDate.now(LISBON).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
				.plusWeeks(NEXT_WEEK.getAndIncrement());
		week = "%d-W%02d".formatted(monday.get(IsoFields.WEEK_BASED_YEAR), monday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		wednesday = monday.plusDays(2);
		thursday = monday.plusDays(3);
		friday = monday.plusDays(4);
		ana = member("Swap Ana Driver", "DRIVER");
		bruno = member("Swap Bruno Driver", "DRIVER");
		carla = member("Swap Carla Driver", "DRIVER");
		diana = member("Swap Diana Driver", "DRIVER");
		crew = member("Swap Crew Member", "CREW_MEMBER");
		publishedAs("PUBLISHED", asFirstPublished());
	}

	@AfterEach
	void tidy() throws Exception {
		pool.shutdownNow();
		approval(false);
	}

	// ---- AC1 ----

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "the times", "the day", "the driver", "another member of the crew", "the colleague's shift",
			"both shifts" })
	@DisplayName("TC-SCRUM-206-01 the colleague accepted and the checks are not back; the week is published with one of the two shifts changed: the swap ends, both are told once that the shift changed, and it can no longer happen")
	void aChangedShiftEndsTheSwap(String changed) throws Exception {
		UUID eva = member("Swap Eva Crew", "CREW_MEMBER");
		UUID swap = accepted();

		publishedAs("PUBLISHED", switch (changed) {
			case "the times" -> List.of(shift(wednesday, "09:00", ana, crew), unchanged(thursday), unchanged(friday));
			case "the day" -> List.of(shift(wednesday, wednesday.minusDays(1), "08:00", ana, crew), unchanged(thursday),
					unchanged(friday));
			case "the driver" -> List.of(shift(wednesday, "08:00", carla, crew), unchanged(thursday), unchanged(friday));
			case "another member of the crew" -> List.of(shift(wednesday, "08:00", ana, eva), unchanged(thursday),
					unchanged(friday));
			case "the colleague's shift" -> List.of(unchanged(wednesday), shift(thursday, "09:00", bruno, crew),
					unchanged(friday));
			default -> List.of(shift(wednesday, "09:00", ana, crew), shift(thursday, "09:00", bruno, crew),
					unchanged(friday));
		});

		ended(swap);
		assertThat(supervisorTold(swap)).isEmpty();
		// The worker's answers arrive after that, and the colleague accepts again
		List<UUID> holders = holders();
		checksOf(swap).forEach(this::eligible);
		refused(act(swap, "accept", bruno));
		assertThat(statusOf(swap)).isEqualTo("REJECTED");
		assertThat(holders()).isEqualTo(holders);
		assertThat(told(ana, swap)).containsExactly("SWAP_REJECTED");
	}

	@Test
	@DisplayName("TC-SCRUM-206-01 the colleague has not answered yet: the swap ends too, both are told, and they can no longer accept or decline it")
	void aSwapNotYetAnsweredEndsToo() throws Exception {
		UUID swap = asked();

		publishedAs("PUBLISHED", wednesdayAnHourLater());

		ended(swap);
		refused(act(swap, "accept", bruno));
		refused(act(swap, "decline", bruno));
		assertThat(told(ana, swap)).containsExactly("SWAP_REJECTED");
	}

	@Test
	@DisplayName("TC-SCRUM-206-01 after that, the same two shifts can be swapped as they are now")
	void theyCanAskAgain() throws Exception {
		accepted();
		publishedAs("PUBLISHED", wednesdayAnHourLater());

		UUID again = accepted();
		checksOf(again).forEach(this::eligible);

		assertThat(statusOf(again)).isEqualTo("ACCEPTED");
		assertThat(holders()).containsExactly(bruno, ana, diana);
	}

	// ---- AC2 ----

	@Test
	@DisplayName("TC-SCRUM-206-02 the swap waits for the supervisor: it ends, the supervisor reads that it no longer waits for them and why, is told too, and can neither approve nor reject it")
	void aSwapWaitingForApprovalEnds() throws Exception {
		approval(true);
		UUID swap = accepted();
		checksOf(swap).forEach(this::eligible);
		assertThat(supervisorTold(swap)).containsExactly("SWAP_APPROVAL_REQUESTED");
		assertThat(read(swap, MockTokens.supervisor()).path("status").asString()).isEqualTo("AWAITING_APPROVAL");

		publishedAs("PUBLISHED", wednesdayAnHourLater());

		ended(swap);
		assertThat(supervisorTold(swap)).containsExactly("SWAP_REJECTED", "SWAP_APPROVAL_REQUESTED");
		// The app keeps it under "Need your answer" only while this says AWAITING_APPROVAL
		JsonNode seen = read(swap, MockTokens.supervisor());
		assertThat(seen.path("status").asString()).isEqualTo("REJECTED");
		assertThat(seen.path("rejectionReason").asString()).isEqualTo(REASON);
		assertThat(seen.path("shiftChanged").asBoolean(false)).isTrue();
		assertThat(about(swap, notificationsOf(MockTokens.SUPERVISOR_ID, "SUPERVISOR"))).extracting(
				each -> each.path("type").asString(), each -> each.path("reason").asString(null)).containsExactly(
						tuple("SWAP_REJECTED", "SHIFT_CHANGED"), tuple("SWAP_APPROVAL_REQUESTED", null));
		refused(approve(swap));
		refused(reject(swap));
		assertThat(holders()).containsExactly(ana, bruno, diana);
		assertThat(read(swap, MockTokens.supervisor()).path("rejectionReason").asString()).isEqualTo(REASON);
	}

	@Test
	@DisplayName("TC-SCRUM-206-06 the supervisor rejects another swap of the same two members: it does not say that a shift changed, and the one that ended for that still does")
	void aRejectionBySomeoneIsNotAChangedShift() throws Exception {
		UUID ended = accepted();
		publishedAs("PUBLISHED", wednesdayAnHourLater());
		approval(true);
		UUID rejected = accepted();
		checksOf(rejected).forEach(this::eligible);

		assertThat(reject(rejected).getStatus()).isEqualTo(200);

		for (UUID member : List.of(ana, bruno)) {
			JsonNode seen = read(rejected, bearer(member));
			assertThat(seen.path("status").asString()).isEqualTo("REJECTED");
			assertThat(seen.path("rejectionReason").asString()).isEqualTo("Not this week");
			assertThat(seen.has("shiftChanged")).isFalse();
			JsonNode told = about(rejected, notificationsOf(member, "MEMBER")).getFirst();
			assertThat(told.path("type").asString()).isEqualTo("SWAP_REJECTED");
			assertThat(told.path("reason").isNull()).isTrue();
			assertThat(told.path("note").asString()).isEqualTo("Not this week");
		}
		ended(ended);
	}

	// ---- AC3 ----

	@Test
	@DisplayName("TC-SCRUM-206-03 the week is published and neither shift changed: the swap goes on, nobody is told it ended, and it is applied")
	void aSwapOnUnchangedShiftsGoesOn() throws Exception {
		UUID swap = accepted();

		publishedAs("PUBLISHED", fridayAnHourLater());

		assertThat(statusOf(swap)).isEqualTo("PENDING");
		assertThat(read(swap, bearer(ana)).has("shiftChanged")).isFalse();
		assertThat(told(ana, swap)).isEmpty();
		assertThat(told(bruno, swap)).containsExactly("SWAP_REQUESTED");
		checksOf(swap).forEach(this::eligible);
		assertThat(statusOf(swap)).isEqualTo("ACCEPTED");
		assertThat(read(swap, bearer(ana)).has("shiftChanged")).isFalse();
		assertThat(holders()).containsExactly(bruno, ana, diana);
	}

	@Test
	@DisplayName("TC-SCRUM-206-03 the same while it waits for the supervisor, who can still approve it")
	void aSwapWaitingForApprovalGoesOn() throws Exception {
		approval(true);
		UUID swap = accepted();
		checksOf(swap).forEach(this::eligible);

		publishedAs("PUBLISHED", fridayAnHourLater());

		assertThat(supervisorTold(swap)).containsExactly("SWAP_APPROVAL_REQUESTED");
		assertThat(approve(swap).getStatus()).isEqualTo(200);
		assertThat(holders()).containsExactly(bruno, ana, diana);
	}

	@Test
	@DisplayName("TC-SCRUM-206-03 a publication with a shift changed that ends blocked changes nothing: the swap goes on")
	void aBlockedPublicationEndsNothing() throws Exception {
		UUID swap = accepted();
		UUID publication = send(wednesdayAnHourLater());
		List<UUID> checks = checksOfWeek(publication);
		publications.onEvaluated(checks.getFirst(), "INELIGIBLE", List.of("RN06"), List.of(), ENGINE, Instant.now(),
				UUID.randomUUID());
		checks.subList(1, checks.size()).forEach(this::checked);
		assertThat(publicationStatus(publication)).isEqualTo("BLOCKED");

		assertThat(statusOf(swap)).isEqualTo("PENDING");
		assertThat(told(ana, swap)).isEmpty();
		checksOf(swap).forEach(this::eligible);
		assertThat(statusOf(swap)).isEqualTo("ACCEPTED");
	}

	// ---- AC4 ----

	@Test
	@DisplayName("TC-SCRUM-206-04 the week is published without one of the two shifts: the swap ends in the same way")
	void aDeletedShiftEndsTheSwap() throws Exception {
		UUID swap = accepted();

		publishedAs("PUBLISHED", List.of(unchanged(wednesday), unchanged(friday)));

		ended(swap);
		checksOf(swap).forEach(this::eligible);
		refused(act(swap, "accept", bruno));
		assertThat(statusOf(swap)).isEqualTo("REJECTED");
	}

	@Test
	@DisplayName("TC-SCRUM-206-04 the same when every shift of the week is deleted, which is published at once, and the swap waits for the supervisor")
	void aDeletedWeekEndsTheSwap() throws Exception {
		approval(true);
		UUID swap = accepted();
		checksOf(swap).forEach(this::eligible);

		publishedAs("PUBLISHED", List.of());

		ended(swap);
		assertThat(supervisorTold(swap)).containsExactly("SWAP_REJECTED", "SWAP_APPROVAL_REQUESTED");
		refused(approve(swap));
	}

	// ---- The swap and the publication at the same moment ----

	@Test
	@DisplayName("TC-SCRUM-206-05 the last answer that applies the swap and the publication that changes a shift, at the same moment, many times: the swap is done and the week is blocked, or the week is published and the swap ends; never both")
	void applyingAndPublishingAtOnce() throws Exception {
		race(() -> {
			UUID swap = accepted();
			List<UUID> checks = checksOf(swap);
			eligible(checks.getFirst());
			return new Round(swap, () -> {
				eligible(checks.getLast());
				return null;
			});
		});
	}

	@Test
	@DisplayName("TC-SCRUM-206-05 the same for the supervisor's approval, which answers 200 or 409")
	void approvingAndPublishingAtOnce() throws Exception {
		approval(true);
		race(() -> {
			UUID swap = accepted();
			checksOf(swap).forEach(this::eligible);
			return new Round(swap, () -> approve(swap));
		});
	}

	@Test
	@DisplayName("TC-SCRUM-206-05 the same for the colleague's Accept, whose checks are not back: the swap always ends")
	void acceptingAndPublishingAtOnce() throws Exception {
		Map<String, Integer> outcomes = race(() -> {
			UUID swap = asked();
			return new Round(swap, () -> act(swap, "accept", bruno));
		});
		assertThat(outcomes).containsOnlyKeys("ended");
	}

	/** One swap ready for its last step, and that step; it answers what the API did, or null when it is not a request. */
	private record Round(UUID swap, Callable<MockHttpServletResponse> lastStep) {
	}

	/**
	 * The swap's last step at the moment the last check of the week arrives, which starts Wednesday an hour later. Each
	 * round starts one of the two up to 8 ms before the other, so that both come first.
	 */
	private Map<String, Integer> race(Callable<Round> prepared) throws Exception {
		Map<String, Integer> outcomes = new TreeMap<>();
		for (int round = 0; round < ROUNDS; round++) {
			Round swapping = prepared.call();
			UUID swap = swapping.swap();
			UUID publication = send(wednesdayAnHourLater());
			List<UUID> checks = checksOfWeek(publication);
			checks.subList(1, checks.size()).forEach(this::checked);

			long ahead = (round % 9 - 4) * 2L;
			Future<MockHttpServletResponse> step = pool.schedule(swapping.lastStep(), Math.max(0, -ahead), TimeUnit.MILLISECONDS);
			Future<?> publishing = pool.schedule(() -> checked(checks.getFirst()), Math.max(0, ahead), TimeUnit.MILLISECONDS);
			publishing.get(30, TimeUnit.SECONDS);
			MockHttpServletResponse answer = step.get(30, TimeUnit.SECONDS);

			if ("ACCEPTED".equals(statusOf(swap))) {
				outcomes.merge("done", 1, Integer::sum);
				assertThat(publicationStatus(publication)).isEqualTo("BLOCKED");
				assertThat(holders()).containsExactly(bruno, ana, diana);
				assertThat(told(ana, swap)).containsExactly("SWAP_APPLIED");
				assertThat(answer == null ? 200 : answer.getStatus()).isEqualTo(200);
			} else {
				outcomes.merge("ended", 1, Integer::sum);
				assertThat(publicationStatus(publication)).isEqualTo("PUBLISHED");
				assertThat(holders()).containsExactly(ana, bruno, diana);
				ended(swap);
				if (answer != null && answer.getStatus() != 202) {
					refused(answer);
				}
			}
			publishedAs("PUBLISHED", asFirstPublished());
		}
		log.info("SCRUM-206 race: {} rounds, {}", ROUNDS, outcomes);
		return outcomes;
	}

	/** The swap ended because a shift changed: both members can read it, and were told once, with the reason (TC-SCRUM-206-06). */
	private void ended(UUID swap) throws Exception {
		for (UUID member : List.of(ana, bruno)) {
			JsonNode seen = read(swap, bearer(member));
			assertThat(seen.path("status").asString()).isEqualTo("REJECTED");
			assertThat(seen.path("rejectionReason").asString()).isEqualTo(REASON);
			assertThat(seen.path("shiftChanged").asBoolean(false)).isTrue();
			List<JsonNode> rejected = about(swap, notificationsOf(member, "MEMBER")).stream()
					.filter(each -> "SWAP_REJECTED".equals(each.path("type").asString())).toList();
			assertThat(rejected).hasSize(1);
			assertThat(rejected.getFirst().path("note").asString()).isEqualTo(REASON);
			assertThat(rejected.getFirst().path("reason").asString("")).isEqualTo("SHIFT_CHANGED");
		}
		assertThat(told(ana, swap)).doesNotContain("SWAP_APPLIED");
	}

	// ---- What the people do ----

	/** Ana asks Bruno. */
	private UUID asked() throws Exception {
		MockHttpServletResponse created = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, bearer(ana))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(driverSlot(wednesday),
						driverSlot(thursday)))).andExpect(status().isCreated()).andReturn().getResponse();
		return UUID.fromString(objectMapper.readTree(created.getContentAsString()).path("id").asString());
	}

	/** Ana asks Bruno, who accepts: each is being checked for the shift they would take. */
	private UUID accepted() throws Exception {
		UUID swap = asked();
		assertThat(act(swap, "accept", bruno).getStatus()).isEqualTo(202);
		return swap;
	}

	private List<UUID> checksOf(UUID swap) {
		return jdbc.queryForList("SELECT id FROM swap_check WHERE swap_request_id = ?", UUID.class, swap);
	}

	private void eligible(UUID swapCheck) {
		assertThat(swapChecks.onEvaluated(swapCheck, "ELIGIBLE", List.of(), ENGINE, Instant.now(), UUID.randomUUID())).isTrue();
	}

	private MockHttpServletResponse act(UUID swap, String action, UUID member) throws Exception {
		return answer(action, post("/api/v1/swaps/" + swap + "/" + action), bearer(member));
	}

	private MockHttpServletResponse approve(UUID swap) throws Exception {
		return answer("approve", post("/api/v1/swaps/" + swap + "/approve"), MockTokens.supervisor());
	}

	private MockHttpServletResponse reject(UUID swap) throws Exception {
		return answer("reject", post("/api/v1/swaps/" + swap + "/reject").contentType(MediaType.APPLICATION_JSON)
				.content("{\"reason\":\"Not this week\"}"), MockTokens.supervisor());
	}

	// The answer is checked against the spec
	private MockHttpServletResponse answer(String action, MockHttpServletRequestBuilder request, String token)
			throws Exception {
		MockHttpServletResponse response = mockMvc.perform(request.header(HttpHeaders.AUTHORIZATION, token)).andReturn()
				.getResponse();
		assertThat(Contracts.responseErrors("POST", "/api/v1/swaps/{id}/" + action, response.getStatus(),
				"application/json", response.getContentAsString())).isEmpty();
		return response;
	}

	private void refused(MockHttpServletResponse response) throws Exception {
		assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(409);
		assertThat(objectMapper.readTree(response.getContentAsString()).path("errors").get(0).path("code").asString())
				.isEqualTo("already_closed");
	}

	private void approval(boolean on) throws Exception {
		mockMvc.perform(put("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content("{\"approvalRequired\":%s}".formatted(on)))
				.andExpect(status().isOk());
	}

	private static String bearer(UUID member) {
		return MockTokens.bearer(member, "MEMBER");
	}

	// ---- The week as the supervisor's page sends it ----

	private List<String> asFirstPublished() {
		return List.of(unchanged(wednesday), unchanged(thursday), unchanged(friday));
	}

	private List<String> wednesdayAnHourLater() {
		return List.of(shift(wednesday, "09:00", ana, crew), unchanged(thursday), unchanged(friday));
	}

	private List<String> fridayAnHourLater() {
		return List.of(unchanged(wednesday), unchanged(thursday), shift(friday, "09:00", diana, crew));
	}

	private String unchanged(LocalDate day) {
		return shift(day, "08:00", day.equals(wednesday) ? ana : day.equals(thursday) ? bruno : diana, crew);
	}

	private String shift(LocalDate day, String start, UUID driver, UUID crewMember) {
		return shift(day, day, start, driver, crewMember);
	}

	/** The shift that is on this day, moved to another. */
	private String shift(LocalDate day, LocalDate movedTo, String start, UUID driver, UUID crewMember) {
		UUID id = shiftOn(day);
		return """
				{"key":"%s","id":%s,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s",
				 "crew":[{"role":"DRIVER","count":1},{"role":"CREW_MEMBER","count":1}],
				 "assigned":[{"role":"DRIVER","memberId":"%s"},{"role":"CREW_MEMBER","memberId":"%s"}]}"""
				.formatted(day, id == null ? "null" : "\"" + id + "\"", movedTo, instant(movedTo, start),
						instant(movedTo, "20:00"), driver, crewMember);
	}

	/** With the people the supervisor sees on each shift now. */
	private UUID send(List<String> shifts) throws Exception {
		String seen = jdbc.queryForList("SELECT id FROM piquete WHERE duty_date BETWEEN ? AND ?", UUID.class,
				wednesday.minusDays(2), friday).stream()
				.map(id -> "{\"shiftId\":\"%s\",\"assigned\":[%s]}".formatted(id, jdbc.query(
						"SELECT role, member_id FROM assignment WHERE piquete_id = ? AND status = 'CONFIRMED'",
						(row, n) -> "{\"role\":\"%s\",\"memberId\":\"%s\"}".formatted(row.getString(1), row.getString(2)), id)
						.stream().collect(Collectors.joining(","))))
				.collect(Collectors.joining(","));
		String body = "{\"week\":\"%s\",\"shifts\":[%s],\"seen\":[%s]}".formatted(week, String.join(",", shifts), seen);
		return UUID.fromString(objectMapper.readTree(mockMvc.perform(post("/api/v1/schedule-publications")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()).contentType(MediaType.APPLICATION_JSON)
						.content(body)).andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString())
				.path("id").asString());
	}

	private void publishedAs(String expected, List<String> shifts) throws Exception {
		UUID publication = send(shifts);
		checksOfWeek(publication).forEach(this::checked);
		assertThat(publicationStatus(publication)).isEqualTo(expected);
	}

	private List<UUID> checksOfWeek(UUID publication) {
		return jdbc.queryForList("SELECT id FROM assignment WHERE publication_id = ?", UUID.class, publication);
	}

	private void checked(UUID assignment) {
		assertThat(publications.onEvaluated(assignment, "ELIGIBLE", List.of(), List.of(), ENGINE, Instant.now(), UUID.randomUUID()))
				.isTrue();
	}

	private static Instant instant(LocalDate day, String time) {
		return day.atTime(LocalTime.parse(time)).atZone(LISBON).toInstant();
	}

	// ---- What can be seen afterwards ----

	private UUID shiftOn(LocalDate day) {
		return jdbc.queryForList("SELECT id FROM piquete WHERE duty_date = ?", UUID.class, day).stream().findFirst()
				.orElse(null);
	}

	private UUID driverSlot(LocalDate day) {
		return jdbc.queryForObject("SELECT id FROM slot WHERE piquete_id = ? AND role = 'DRIVER'", UUID.class, shiftOn(day));
	}

	/** Who drives on each shift of the week, in the order of the days. */
	private List<UUID> holders() {
		return jdbc.queryForList("SELECT member_id FROM assignment WHERE status = 'CONFIRMED' AND role = 'DRIVER' AND piquete_id IN "
				+ "(SELECT id FROM piquete WHERE duty_date BETWEEN ? AND ?) ORDER BY starts_at", UUID.class,
				wednesday.minusDays(2), friday);
	}

	private String publicationStatus(UUID publication) {
		return jdbc.queryForObject("SELECT status FROM week_publication WHERE id = ?", String.class, publication);
	}

	private String statusOf(UUID swap) {
		return jdbc.queryForObject("SELECT status FROM swap_request WHERE id = ?", String.class, swap);
	}

	private JsonNode read(UUID swap, String token) throws Exception {
		String body = mockMvc.perform(get("/api/v1/swaps/" + swap).header(HttpHeaders.AUTHORIZATION, token))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		assertThat(Contracts.responseErrors("GET", "/api/v1/swaps/{id}", 200, "application/json", body)).isEmpty();
		return objectMapper.readTree(body);
	}

	/** The types of the member's notifications about this swap, newest first. */
	private List<String> told(UUID member, UUID swap) throws Exception {
		return types(about(swap, notificationsOf(member, "MEMBER")));
	}

	private List<String> supervisorTold(UUID swap) throws Exception {
		return types(about(swap, notificationsOf(MockTokens.SUPERVISOR_ID, "SUPERVISOR")));
	}

	private static List<JsonNode> about(UUID swap, List<JsonNode> notifications) {
		return notifications.stream().filter(each -> swap.toString().equals(each.path("swapRequestId").asString(""))).toList();
	}
}
