package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.IsoFields;
import java.time.temporal.TemporalAdjusters;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.support.TransactionTemplate;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;

/**
 * SCRUM-205: Ana can't come, colleagues are asked to cover her, and the supervisor puts Diana on her slot by publishing
 * the week. The request is then closed, so nobody else ends up on the slot. The worker is replaced by its answers.
 * Synthetic data only.
 */
class PublicationClosesCoverIT extends CoverITSupport {

	private static final Logger log = LoggerFactory.getLogger(PublicationClosesCoverIT.class);

	/** Over four years ahead: the other tests on this database publish weeks before that. */
	private static final AtomicInteger NEXT_WEEK = new AtomicInteger(230);

	/** How many times each race is run: -Dcover.race.rounds=200 for a longer one. */
	private static final int ROUNDS = Integer.getInteger("cover.race.rounds", 20);

	private static final String ENGINE = "REGRAS_V6";

	@Autowired
	WeekPublicationService publications;

	@Autowired
	TransactionTemplate transactions;

	/** One person of the crew, as the page sends them. */
	private record Placed(String role, UUID member) {
	}

	private final ExecutorService pool = Executors.newFixedThreadPool(2);
	private LocalDate wednesday;
	private String week;
	private UUID shift;
	private UUID driverSlot;
	private UUID ana;
	private UUID bruno;
	private UUID carla;
	private UUID diana;
	private UUID crew;

	/** Published through the API: one shift, on Wednesday, with Ana driving and a crew member. */
	@BeforeEach
	void aPublishedWeek() throws Exception {
		LocalDate monday = LocalDate.now(LISBON).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
				.plusWeeks(NEXT_WEEK.getAndIncrement());
		wednesday = monday.plusDays(2);
		week = "%d-W%02d".formatted(monday.get(IsoFields.WEEK_BASED_YEAR), monday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		ana = member("Close Ana Driver", "DRIVER");
		bruno = member("Close Bruno Driver", "DRIVER");
		carla = member("Close Carla Driver", "DRIVER");
		diana = member("Close Diana Driver", "DRIVER");
		crew = member("Close Crew Member", "CREW_MEMBER");
		published(week(null, "08:00", 1, driver(ana), crew(crew)));
		shift = jdbc.queryForObject("SELECT id FROM piquete WHERE duty_date = ?", UUID.class, wednesday);
		driverSlot = jdbc.queryForObject("SELECT id FROM slot WHERE piquete_id = ? AND role = 'DRIVER'", UUID.class, shift);
	}

	@AfterEach
	void tidy() throws Exception {
		pool.shutdownNow();
		approval(false);
	}

	// ---- AC1 and AC2 ----

	@Test
	@DisplayName("TC-SCRUM-205-01 the supervisor publishes someone else on the slot: the cover request is closed, an acceptance after that answers already_filled, and one member is on the slot")
	void aPublicationClosesTheRequest() throws Exception {
		UUID cover = cannotCome(ana, driverSlot);
		asked(cover, bruno, carla);

		published(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));

		assertThat(statusOf(cover)).isEqualTo("CLOSED");
		refused(accept(cover, carla), "already_filled");
		refused(accept(cover, carla), "already_filled");
		assertThat(on(driverSlot)).containsExactly(diana);
	}

	@Test
	@DisplayName("TC-SCRUM-205-01 the member the supervisor put on the slot can't come either: the slot is open again, with a new request")
	void whoWasPublishedCanAlsoNotCome() throws Exception {
		UUID first = cannotCome(ana, driverSlot);
		published(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));

		UUID second = cannotCome(diana, driverSlot);

		assertThat(second).isNotEqualTo(first);
		assertThat(on(driverSlot)).isEmpty();
		asked(second, carla);
		assertThat(accept(second, carla).getStatus()).isEqualTo(200);
		assertThat(on(driverSlot)).containsExactly(carla);
	}

	@Test
	@DisplayName("TC-SCRUM-205-01 a request left open on a slot that already has a member, from before SCRUM-205, puts nobody else on it")
	void aRequestLeftOpenBeforeGivesNothing() throws Exception {
		UUID cover = cannotCome(ana, driverSlot);
		asked(cover, carla);
		published(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));

		jdbc.update("UPDATE cover_request SET status = 'OPEN' WHERE id = ?", cover);
		refused(accept(cover, carla), "already_filled");
		jdbc.update("UPDATE cover_request SET status = 'AWAITING', awaiting_member_id = ?, awaiting_since = now() "
				+ "WHERE id = ?", carla, cover);
		jdbc.update("UPDATE cover_offer SET status = 'ACCEPTED', accepted_at = now() WHERE cover_request_id = ? "
				+ "AND member_id = ?", cover, carla);
		approval(true);
		refused(approve(cover), "not_awaiting");

		assertThat(on(driverSlot)).containsExactly(diana);
	}

	@Test
	@DisplayName("TC-SCRUM-205-02 whoever was asked is told that the shift is covered, on the same request, so the app takes the answer away; so are the member who can't come and the supervisor, but not who is on it now")
	void everyoneAskedIsToldTheShiftIsCovered() throws Exception {
		UUID cover = cannotCome(ana, driverSlot);
		asked(cover, bruno, carla, diana);

		published(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));

		assertThat(told(bruno, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
		assertThat(told(carla, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
		assertThat(told(ana, cover)).containsExactly("COVER_FILLED");
		assertThat(supervisorTold(cover)).containsExactly("COVER_FILLED", "SLOT_OPENED");
		// Diana reads that she was put on the shift, not that someone covered it
		assertThat(told(diana, cover)).containsExactly("COVER_REQUESTED");
		assertThat(types(notificationsOf(diana, "MEMBER"))).first().isEqualTo("ADDED_TO_SHIFT");
		assertThat(refusal(accept(cover, diana))).containsEntry("code", "no_longer_eligible").containsEntry("reason", "ON_DUTY");
	}

	@Test
	@DisplayName("TC-SCRUM-205-02 a member asked whose check was asked for again, or who became unavailable, is told too and gets the same answer; an answer of the worker after that asks nobody")
	void whoIsCheckedAgainIsToldToo() throws Exception {
		UUID cover = cannotCome(ana, driverSlot);
		asked(cover, bruno, carla);
		covers.withdraw(bruno, instant("10:00"), instant("12:00"), CoverOffer.Withdrawal.UNAVAILABLE);
		// Carla got a shift on the Sunday before: accepting asks for another check
		Instant sunday = instant("10:00").minus(Duration.ofDays(3));
		holds(shift(SlotRole.DRIVER, sunday, sunday.plus(Duration.ofHours(8))), carla, sunday, sunday.plus(Duration.ofHours(8)));
		assertThat(refusal(accept(cover, carla))).containsEntry("message", "Check pending");

		published(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));

		assertThat(told(carla, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
		assertThat(told(bruno, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
		refused(accept(cover, carla), "already_filled");
		refused(accept(cover, bruno), "already_filled");
		covers.onEvaluated(offersOf(cover).get(carla), "ELIGIBLE", List.of(), ENGINE);
		assertThat(told(carla, cover)).hasSize(2);
		refused(accept(cover, carla), "already_filled");
	}

	@Test
	@DisplayName("TC-SCRUM-205-02 the last member asked is the one the supervisor publishes: the supervisor is not alerted that nobody can cover")
	void theSupervisorIsNotAlertedForASlotTheyFilled() throws Exception {
		UUID cover = cannotCome(ana, driverSlot);
		offersOf(cover).forEach((member, offer) -> covers.onEvaluated(offer, member.equals(diana) ? "ELIGIBLE" : "INELIGIBLE",
				member.equals(diana) ? List.of() : List.of("RN06"), ENGINE));

		published(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));

		assertThat(supervisorTold(cover)).containsExactly("COVER_FILLED", "SLOT_OPENED");
	}

	// ---- AC3 ----

	@Test
	@DisplayName("TC-SCRUM-205-03 an acceptance that arrives while the publication is being stored waits for it, and answers already_filled")
	void anAcceptanceWaitsForThePublicationBeingStored() throws Exception {
		UUID cover = cannotCome(ana, driverSlot);
		asked(cover, carla);
		UUID publication = send(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));
		UUID last = allButOneChecked(publication);

		CountDownLatch published = new CountDownLatch(1);
		CompletableFuture<Void> publishing = CompletableFuture.runAsync(() -> transactions.executeWithoutResult(tx -> {
			check(last);
			published.countDown();
			// Stored only once the acceptance waits for it
			await().atMost(Duration.ofSeconds(15)).until(() -> jdbc.queryForObject(
					"SELECT count(*) > 0 FROM pg_stat_activity WHERE wait_event_type = 'Lock'", Boolean.class));
		}), pool);
		assertThat(published.await(15, TimeUnit.SECONDS)).isTrue();
		MockHttpServletResponse answer = accept(cover, carla);
		publishing.get(30, TimeUnit.SECONDS);

		refused(answer, "already_filled");
		assertThat(publicationStatus(publication)).isEqualTo("PUBLISHED");
		assertThat(on(driverSlot)).containsExactly(diana);
	}

	@Test
	@DisplayName("TC-SCRUM-205-03 accepting and publishing at the same moment, many times: one member is on the slot, and the other side is told")
	void acceptingAndPublishingAtOnce() throws Exception {
		race("accept", (cover, answer, publication) -> {
			if (answer.getStatus() == 200) {
				assertThat(on(driverSlot)).containsExactly(carla);
				// The supervisor is told: nothing was published, and who is on the shift is named
				JsonNode blocked = read(publication);
				assertThat(blocked.path("status").asString()).isEqualTo("BLOCKED");
				assertThat(blocked.path("conflicts").get(0).path("type").asString()).isEqualTo("SHIFT_CHANGED");
				assertThat(blocked.path("conflicts").get(0).path("onShift").toString()).contains(carla.toString());
				return "accepted";
			}
			refused(answer, "already_filled");
			assertThat(publicationStatus(publication)).isEqualTo("PUBLISHED");
			assertThat(on(driverSlot)).containsExactly(diana);
			assertThat(told(carla, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
			return "published";
		});
	}

	@Test
	@DisplayName("TC-SCRUM-205-03 the same when acceptances wait for the supervisor: the published member is on the slot, and whoever accepted is told")
	void acceptingForApprovalAndPublishingAtOnce() throws Exception {
		approval(true);
		race("accept", (cover, answer, publication) -> {
			assertThat(publicationStatus(publication)).isEqualTo("PUBLISHED");
			assertThat(on(driverSlot)).containsExactly(diana);
			assertThat(statusOf(cover)).isEqualTo("CLOSED");
			assertThat(told(carla, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
			if (answer.getStatus() == 202) {
				return "accepted";
			}
			refused(answer, "already_filled");
			return "published";
		});
	}

	@Test
	@DisplayName("TC-SCRUM-205-03 the same for an approval and a publication at the same moment")
	void approvingAndPublishingAtOnce() throws Exception {
		approval(true);
		race("approve", (cover, answer, publication) -> {
			if (answer.getStatus() == 200) {
				assertThat(on(driverSlot)).containsExactly(carla);
				assertThat(publicationStatus(publication)).isEqualTo("BLOCKED");
				return "accepted";
			}
			refused(answer, "not_awaiting");
			assertThat(publicationStatus(publication)).isEqualTo("PUBLISHED");
			assertThat(on(driverSlot)).containsExactly(diana);
			assertThat(told(carla, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
			return "published";
		});
	}

	// ---- AC4 ----

	@Test
	@DisplayName("TC-SCRUM-205-04 a cover waiting for the supervisor when the slot is filled by a publication can no longer be approved, and the member who accepted is told")
	void aCoverWaitingForApprovalIsClosed() throws Exception {
		approval(true);
		UUID cover = cannotCome(ana, driverSlot);
		asked(cover, bruno, carla);
		assertThat(accept(cover, carla).getStatus()).isEqualTo(202);

		published(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));

		assertThat(statusOf(cover)).isEqualTo("CLOSED");
		refused(approve(cover), "not_awaiting");
		assertThat(on(driverSlot)).containsExactly(diana);
		assertThat(told(carla, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
		// The app takes Approve away from the supervisor with the same notification
		assertThat(supervisorTold(cover)).containsExactly("COVER_FILLED", "COVER_APPROVAL_REQUESTED", "SLOT_OPENED");
		refused(accept(cover, carla), "already_filled");
	}

	@Test
	@DisplayName("TC-SCRUM-205-04 the supervisor publishes the very member whose acceptance waits: they are on the slot, and are not told that someone else covered it")
	void whoWaitsForApprovalIsPublished() throws Exception {
		approval(true);
		UUID cover = cannotCome(ana, driverSlot);
		asked(cover, bruno, carla);
		assertThat(accept(cover, carla).getStatus()).isEqualTo(202);

		published(week(seen(crew(crew)), "08:00", 1, driver(carla), crew(crew)));

		assertThat(on(driverSlot)).containsExactly(carla);
		refused(approve(cover), "not_awaiting");
		assertThat(told(carla, cover)).containsExactly("COVER_REQUESTED");
		assertThat(told(bruno, cover)).containsExactly("COVER_FILLED", "COVER_REQUESTED");
	}

	// ---- AC5 ----

	@Test
	@DisplayName("TC-SCRUM-205-05 the week is published with the slot still open: the request stays open and can be accepted, whether the shift changed or not")
	void aSlotStillOpenKeepsItsRequest() throws Exception {
		UUID cover = cannotCome(ana, driverSlot);
		asked(cover, carla);

		published(week(seen(crew(crew)), "08:00", 1, crew(crew)));
		assertThat(statusOf(cover)).isEqualTo("OPEN");
		published(week(seen(crew(crew)), "09:00", 1, crew(crew)));
		assertThat(statusOf(cover)).isEqualTo("OPEN");

		assertThat(told(carla, cover)).containsExactly("COVER_REQUESTED");
		assertThat(accept(cover, carla).getStatus()).isEqualTo(200);
		assertThat(on(driverSlot)).containsExactly(carla);
	}

	@Test
	@DisplayName("TC-SCRUM-205-05 of two alike slots one is still open after the publication: the request stays open for that one, whichever of the two the member who stays is given")
	void ofTwoAlikeSlotsTheOneStillOpenKeepsTheRequest() throws Exception {
		UUID eva = member("Close Eva Crew", "CREW_MEMBER");
		UUID filipe = member("Close Filipe Crew", "CREW_MEMBER");
		published(week(seen(driver(ana), crew(crew)), "08:00", 2, driver(ana), crew(crew), crew(eva)));
		// The publication gives the slots in the order of their ids: the member on the first one can't come
		List<UUID> slots = jdbc.queryForList("SELECT id FROM slot WHERE piquete_id = ? AND role = 'CREW_MEMBER'", UUID.class,
				shift);
		UUID first = Collections.min(slots);
		UUID leaves = on(first).getFirst();
		UUID stays = leaves.equals(eva) ? crew : eva;
		UUID cover = cannotCome(leaves, first);
		asked(cover, filipe);

		published(week(seen(driver(ana), crew(stays)), "09:00", 2, driver(ana), crew(stays)));

		assertThat(statusOf(cover)).isEqualTo("OPEN");
		assertThat(told(filipe, cover)).containsExactly("COVER_REQUESTED");
		assertThat(accept(cover, filipe).getStatus()).isEqualTo(200);
		assertThat(slots.stream().map(this::on)).allSatisfy(members -> assertThat(members).hasSize(1));
		assertThat(slots.stream().flatMap(slot -> on(slot).stream())).containsExactlyInAnyOrder(stays, filipe);
		assertThat(accept(cover, filipe).getStatus()).isEqualTo(200);
	}

	@Test
	@DisplayName("TC-SCRUM-205-05 of two alike slots both open, the publication fills one: one request is closed and the other stays open")
	void ofTwoRequestsOneIsLeft() throws Exception {
		UUID eva = member("Close Eva Crew", "CREW_MEMBER");
		UUID filipe = member("Close Filipe Crew", "CREW_MEMBER");
		published(week(seen(driver(ana), crew(crew)), "08:00", 2, driver(ana), crew(crew), crew(eva)));
		List<UUID> slots = jdbc.queryForList("SELECT id FROM slot WHERE piquete_id = ? AND role = 'CREW_MEMBER'", UUID.class,
				shift);
		for (UUID slot : slots) {
			cannotCome(on(slot).getFirst(), slot);
		}

		published(week(seen(driver(ana)), "08:00", 2, driver(ana), crew(filipe)));

		assertThat(jdbc.queryForList("SELECT request.status FROM cover_request request JOIN slot ON slot.id = request.slot_id "
				+ "WHERE slot.piquete_id = ? ORDER BY slot.status DESC", String.class, shift)).containsExactly("OPEN", "CLOSED");
	}

	// ---- The races ----

	/** What one round left, once both ended: "accepted" or "published", whichever was stored first. */
	private interface Outcome {
		String of(UUID cover, MockHttpServletResponse answer, UUID publication) throws Exception;
	}

	/**
	 * Carla accepts (or the supervisor approves her) at the moment the last check of the week arrives, which puts Diana on
	 * the same slot. Each round starts one of the two up to 8 ms before the other, so that both come first.
	 */
	private void race(String action, Outcome outcome) throws Exception {
		Map<String, Integer> first = new TreeMap<>();
		for (int round = 0; round < ROUNDS; round++) {
			UUID cover = cannotCome(ana, driverSlot);
			asked(cover, bruno, carla);
			boolean approves = "approve".equals(action);
			if (approves) {
				assertThat(accept(cover, carla).getStatus()).isEqualTo(202);
			}
			UUID publication = send(week(seen(crew(crew)), "08:00", 1, driver(diana), crew(crew)));
			UUID last = allButOneChecked(publication);

			long ahead = (round % 9 - 4) * 2L;
			CyclicBarrier go = new CyclicBarrier(2);
			Future<MockHttpServletResponse> answering = pool.submit(after(go, -ahead,
					() -> approves ? approve(cover) : accept(cover, carla)));
			Future<Boolean> publishing = pool.submit(after(go, ahead, () -> check(last)));
			assertThat(publishing.get(30, TimeUnit.SECONDS)).isTrue();

			String winner = outcome.of(cover, answering.get(30, TimeUnit.SECONDS), publication);
			first.merge(winner, 1, Integer::sum);
			published(week(seen(driver(on(driverSlot).getFirst()), crew(crew)), "08:00", 1, driver(ana), crew(crew)));
			assertThat(on(driverSlot)).containsExactly(ana);
		}
		log.info("SCRUM-205 race {}: {} rounds, stored first: {}", action, ROUNDS, first);
		assertThat(first.values().stream().mapToInt(Integer::intValue).sum()).isEqualTo(ROUNDS);
	}

	private static <T> Callable<T> after(CyclicBarrier go, long delayMs, Callable<T> work) {
		return () -> {
			go.await(15, TimeUnit.SECONDS);
			if (delayMs > 0) {
				TimeUnit.MILLISECONDS.sleep(delayMs);
			}
			return work.call();
		};
	}

	// ---- What the people do ----

	private UUID cannotCome(UUID member, UUID slot) throws Exception {
		mockMvc.perform(post("/api/v1/slots/" + slot + "/presence")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(member, "MEMBER"))
						.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"CANNOT_COME\"}"))
				.andExpect(status().isAccepted());
		return jdbc.queryForObject("SELECT id FROM cover_request WHERE slot_id = ? AND status = 'OPEN'", UUID.class, slot);
	}

	/** The worker accepts them for the cover, so they are asked. */
	private void asked(UUID cover, UUID... members) {
		Map<UUID, UUID> offers = offersOf(cover);
		for (UUID member : members) {
			assertThat(covers.onEvaluated(offers.get(member), "ELIGIBLE", List.of(), ENGINE)).isTrue();
			assertThat(offerStatus(offers.get(member))).isEqualTo("OFFERED");
		}
	}

	private MockHttpServletResponse accept(UUID cover, UUID member) throws Exception {
		return answer(cover, "accept", MockTokens.bearer(member, "MEMBER"));
	}

	private MockHttpServletResponse approve(UUID cover) throws Exception {
		return answer(cover, "approve", MockTokens.supervisor());
	}

	// POST /api/v1/cover-requests/{id}/<action>; the answer is checked against the spec
	private MockHttpServletResponse answer(UUID cover, String action, String token) throws Exception {
		MockHttpServletResponse response = mockMvc.perform(post("/api/v1/cover-requests/" + cover + "/" + action)
				.header(HttpHeaders.AUTHORIZATION, token)).andReturn().getResponse();
		assertThat(Contracts.responseErrors("POST", "/api/v1/cover-requests/{id}/" + action, response.getStatus(),
				"application/json", response.getContentAsString())).isEmpty();
		return response;
	}

	private void refused(MockHttpServletResponse response, String code) throws Exception {
		assertThat(refusal(response)).containsEntry("code", code);
	}

	private Map<String, Object> refusal(MockHttpServletResponse response) throws Exception {
		assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(409);
		return objectMapper.readValue(response.getContentAsString(), new TypeReference<>() {
		});
	}

	private void approval(boolean on) throws Exception {
		mockMvc.perform(put("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content("{\"approvalRequired\":%s}".formatted(on)))
				.andExpect(status().isOk());
	}

	// ---- The week as the supervisor's page sends it ----

	private static Placed driver(UUID member) {
		return new Placed("DRIVER", member);
	}

	private static Placed crew(UUID member) {
		return new Placed("CREW_MEMBER", member);
	}

	private static String assigned(Placed... people) {
		return Stream.of(people).map(each -> "{\"role\":\"%s\",\"memberId\":\"%s\"}".formatted(each.role(), each.member()))
				.collect(Collectors.joining(",", "[", "]"));
	}

	/** Who the supervisor saw on the shift. */
	private String seen(Placed... people) {
		return "[{\"shiftId\":\"%s\",\"assigned\":%s}]".formatted(shift, assigned(people));
	}

	private String week(String seen, String start, int crewMembers, Placed... people) {
		String id = shift == null ? "null" : "\"" + shift + "\"";
		return """
				{"week":"%s","shifts":[{"key":"wednesday","id":%s,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s",
				 "crew":[{"role":"DRIVER","count":1},{"role":"CREW_MEMBER","count":%d}],"assigned":%s}]%s}"""
				.formatted(week, id, wednesday, instant(start), instant("20:00"), crewMembers, assigned(people),
						seen == null ? "" : ",\"seen\":" + seen);
	}

	private Instant instant(String time) {
		return wednesday.atTime(LocalTime.parse(time)).atZone(LISBON).toInstant();
	}

	private UUID send(String body) throws Exception {
		return UUID.fromString(objectMapper.readTree(mockMvc.perform(post("/api/v1/schedule-publications")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()).contentType(MediaType.APPLICATION_JSON)
						.content(body)).andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString())
				.path("id").asString());
	}

	private void published(String body) throws Exception {
		UUID publication = send(body);
		check(allButOneChecked(publication));
		assertThat(publicationStatus(publication)).isEqualTo("PUBLISHED");
	}

	/** The worker accepts everyone on the week but one, who is returned. */
	private UUID allButOneChecked(UUID publication) {
		List<UUID> checks = jdbc.queryForList("SELECT id FROM assignment WHERE publication_id = ?", UUID.class, publication);
		checks.subList(1, checks.size()).forEach(this::check);
		return checks.getFirst();
	}

	private boolean check(UUID assignment) {
		return publications.onEvaluated(assignment, "ELIGIBLE", List.of(), ENGINE, Instant.now(), UUID.randomUUID());
	}

	private JsonNode read(UUID publication) throws Exception {
		return objectMapper.readTree(mockMvc.perform(get("/api/v1/schedule-publications/" + publication)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
	}

	// ---- What can be seen afterwards ----

	private String publicationStatus(UUID publication) {
		return jdbc.queryForObject("SELECT status FROM week_publication WHERE id = ?", String.class, publication);
	}

	private String statusOf(UUID cover) {
		return jdbc.queryForObject("SELECT status FROM cover_request WHERE id = ?", String.class, cover);
	}

	/** Everyone confirmed on the slot. */
	private List<UUID> on(UUID slot) {
		return jdbc.queryForList("SELECT member_id FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'", UUID.class,
				slot);
	}

	/** The types of the member's notifications about this request, newest first. */
	private List<String> told(UUID member, UUID cover) throws Exception {
		return types(notified(member, "MEMBER", cover));
	}

	private List<String> supervisorTold(UUID cover) throws Exception {
		return types(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", cover));
	}
}
