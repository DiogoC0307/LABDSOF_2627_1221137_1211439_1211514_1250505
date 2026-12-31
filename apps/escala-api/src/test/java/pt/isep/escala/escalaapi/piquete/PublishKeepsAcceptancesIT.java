package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZonedDateTime;
import java.time.temporal.IsoFields;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.transaction.support.TransactionTemplate;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * SCRUM-202: the supervisor opens a published week and edits it; meanwhile a member accepts a cover or a swap of that
 * week; then the supervisor publishes the week as they had it. Whoever accepted keeps the shift, unless the supervisor
 * has seen them on it and takes them off. The worker is replaced by its answers. Synthetic data only.
 */
class PublishKeepsAcceptancesIT extends CoverITSupport {

	/** Two years ahead: the other tests on this database publish whole weeks, and would find the covers accepted here. */
	private static final AtomicInteger NEXT_WEEK = new AtomicInteger(104);

	private static final String NOBODY = "nobody";

	@Autowired
	CoverAcceptService accepts;

	@Autowired
	WeekPublicationService publications;

	@Autowired
	TransactionTemplate transactions;

	@Autowired
	CoverRequestRepository coverRequests;

	@Autowired
	CoverOfferRepository coverOffers;

	private String week;
	private LocalDate wednesday;
	private LocalDate thursday;
	private LocalDate friday;
	private final Map<String, UUID> people = new LinkedHashMap<>();
	private final Map<LocalDate, UUID> shiftIds = new LinkedHashMap<>();
	private final Map<String, Integer> toldBefore = new LinkedHashMap<>();

	/** Published through the API: Ana drives on Wednesday, Bruno on Thursday, Diana on Friday, with a crew member. */
	@BeforeEach
	void aPublishedWeek() throws Exception {
		LocalDate monday = LocalDate.now(LISBON).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
				.plusWeeks(NEXT_WEEK.getAndIncrement());
		week = "%d-W%02d".formatted(monday.get(IsoFields.WEEK_BASED_YEAR), monday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		wednesday = monday.plusDays(2);
		thursday = monday.plusDays(3);
		friday = monday.plusDays(4);
		for (String driver : List.of("Ana", "Bruno", "Carla", "Diana")) {
			people.put(driver, member("Keep " + driver + " Driver", "DRIVER"));
		}
		people.put("Crew", member("Keep Crew Member", "CREW_MEMBER"));

		publishAndAnswer(week(null, shift(wednesday, "Ana"), shift(thursday, "Bruno"), shift(friday, "Diana")));
		weekShown().forEach(each -> shiftIds.put(LocalDate.parse(each.path("dutyDate").asString()),
				UUID.fromString(each.path("id").asString())));
		assertThat(shiftIds).hasSize(3);
		assertThat(drivers()).containsExactly("Ana", "Bruno", "Diana");
	}

	// ---- AC1 and AC2: the supervisor did not change the shift ----

	@Test
	@DisplayName("TC-SCRUM-202-01 a cover accepted after the week was opened is kept: the member who can't come does not come back, and neither is told of a change")
	void aCoverAcceptedAfterTheWeekWasOpenedIsKept() throws Exception {
		UUID cover = anaCannotCome();
		carlaAccepts(cover);
		UUID covering = driverAssignment(wednesday);

		remember();
		publishAndAnswer(fridayEdited("Ana", "Bruno"));

		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
		assertThat(toldSince("Ana")).isEmpty();
		assertThat(toldSince("Carla")).isEmpty();
		assertThat(toldSince("Bruno")).isEmpty();
		assertThat(toldSince("Diana")).containsExactly("SHIFT_TIMES_CHANGED");
		// Still the cover, so a second tap on Accept and the cover balance find it
		assertThat(driverAssignment(wednesday)).isEqualTo(covering);
		assertThat(jdbc.queryForObject("SELECT cover_request_id FROM assignment WHERE id = ?", UUID.class, covering))
				.isEqualTo(cover);
		mockMvc.perform(post("/api/v1/cover-requests/" + cover + "/accept").header(HttpHeaders.AUTHORIZATION, token("Carla")))
				.andExpect(status().isOk());
	}

	@Test
	@DisplayName("TC-SCRUM-202-01 a cover accepted on a slot that was already open when the week was opened is kept")
	void aCoverAcceptedOnASlotSeenOpenIsKept() throws Exception {
		UUID cover = anaCannotCome();
		String page = fridayEdited(null, "Bruno");
		carlaAccepts(cover);

		remember();
		publishAndAnswer(page);

		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
		assertThat(toldSince("Ana")).isEmpty();
		assertThat(toldSince("Carla")).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-202-02 a swap applied after the week was opened is kept, and neither member is told of a change")
	void aSwapAppliedAfterTheWeekWasOpenedIsKept() throws Exception {
		anaAndBrunoSwap();

		remember();
		publishAndAnswer(fridayEdited("Ana", "Bruno"));

		assertThat(drivers()).containsExactly("Bruno", "Ana", "Diana");
		assertThat(toldSince("Ana")).isEmpty();
		assertThat(toldSince("Bruno")).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-202-02 a swap still waiting for its answer when the week is published can be applied afterwards")
	void aPendingSwapOfUnchangedShiftsSurvivesThePublication() throws Exception {
		UUID swap = anaAsksBruno();
		publishAndAnswer(fridayEdited("Ana", "Bruno"));

		brunoAccepts(swap);

		assertThat(drivers()).containsExactly("Bruno", "Ana", "Diana");
	}

	@Test
	@DisplayName("A slot added to a published shift outside the schedule page is open once the week is published, also when the page did not change that shift")
	void aSlotAddedToAnUnchangedShiftIsOpenOncePublished() throws Exception {
		String twoCrewMembers = "\"crew\":[{\"role\":\"DRIVER\",\"count\":1},{\"role\":\"CREW_MEMBER\",\"count\":2}]";
		mockMvc.perform(put("/api/v1/piquetes/" + shiftIds.get(thursday))
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()).contentType(MediaType.APPLICATION_JSON)
						.content("{\"dutyDate\":\"%s\",\"period\":\"DAY\",\"startsAt\":\"%s\",\"endsAt\":\"%s\",%s}"
								.formatted(thursday, at(thursday, "08:00"), at(thursday, "20:00"), twoCrewMembers)))
				.andExpect(status().isOk());

		publishAndAnswer(week(seen("Ana", "Bruno", "Diana"), shift(wednesday, "Ana"),
				shift(thursday, "Bruno").replaceFirst("\"crew\":\\[[^]]*]", twoCrewMembers),
				shift(friday, "08:00", "21:00", "Diana")));

		List<String> slots = new ArrayList<>();
		shown(thursday).path("slots").forEach(slot -> slots.add(slot.path("status").asString()));
		assertThat(slots).containsExactlyInAnyOrder("FILLED", "FILLED", "OPEN");
		assertThat(driver(thursday)).isEqualTo("Bruno");
	}

	@Test
	@DisplayName("TC-SCRUM-202-01 a cover accepted on a slot the supervisor had filled meanwhile: the shift is kept with both members, and does not stop the one who accepted from being on another")
	void aCoverAcceptedOnASlotFilledMeanwhileIsKept() throws Exception {
		carlaAcceptsWhatDianaHolds();

		publishAndAnswer(fridayEdited("Diana", "Bruno"));
		assertThat(confirmedOn(wednesday)).containsExactlyInAnyOrder("Carla", "Diana");

		// Carla goes on a new shift too: she is checked for it with Wednesday, and has gained no shift meanwhile
		LocalDate saturday = friday.plusDays(1);
		String shown = driver(wednesday); // The week shows one member per slot
		UUID publication = send(week(seen(shown, "Bruno", "Diana"), shift(wednesday, shown), shift(thursday, "Bruno"),
				shift(friday, "08:00", "21:00", "Diana"), shift(saturday, "Carla")));
		UUID onSaturday = jdbc.queryForObject("SELECT id FROM assignment WHERE publication_id = ? AND member_id = ? "
				+ "AND piquete_id <> ?", UUID.class, publication, people.get("Carla"), shiftIds.get(wednesday));
		assertThat(objectMapper.readTree(pedidoOf(onSaturday)).path("candidate").path("otherAssignments")).hasSize(1);
		everyoneEligible(publication);
		assertThat(finished(publication).path("status").asString()).isEqualTo("PUBLISHED");
		assertThat(confirmedOn(wednesday)).containsExactlyInAnyOrder("Carla", "Diana");
	}

	@Test
	@DisplayName("TC-SCRUM-202-03 a cover accepted on a slot the supervisor had filled meanwhile, on a shift they change or delete: the answer names both members, and once seen the week can be published")
	void twoMembersOnASlotBlockTheWeekOnce() throws Exception {
		carlaAcceptsWhatDianaHolds();

		// As the page sends it again: who the answer said is on the shift is now who the supervisor saw
		String edited = shift(wednesday, "09:00", "20:00", "Diana");
		JsonNode blocked = publication(send(week(seen("Diana", "Bruno", "Diana"), edited, shift(thursday, "Bruno"),
				shift(friday, "Diana"))));
		assertThat(changed(blocked)).hasSize(1);
		assertThat(onShift(blocked.path("conflicts").get(0)))
				.containsExactlyInAnyOrder("DRIVER Carla", "DRIVER Diana", "CREW_MEMBER Crew");

		assertThat(changed(publication(send(week(seen("Diana", "Bruno", "Diana"), shift(thursday, "Bruno"),
				shift(friday, "Diana")))))).hasSize(1);
		assertThat(confirmedOn(wednesday)).containsExactlyInAnyOrder("Carla", "Diana");

		remember();
		publishAndAnswer(week(seenAsAnswered(blocked), edited, shift(thursday, "Bruno"), shift(friday, "Diana")));
		assertThat(confirmedOn(wednesday)).containsExactly("Diana");
		assertThat(toldSince("Carla")).containsExactly("REMOVED_FROM_SHIFT");
		assertThat(toldSince("Diana")).containsExactly("SHIFT_TIMES_CHANGED");
	}

	@Test
	@DisplayName("TC-SCRUM-202-03 a shift with two members on a slot can be deleted once the supervisor has seen both, and both are told")
	void aShiftWithTwoMembersOnASlotCanBeDeleted() throws Exception {
		carlaAcceptsWhatDianaHolds();
		JsonNode blocked = publication(send(week(seen("Diana", "Bruno", "Diana"), shift(thursday, "Bruno"),
				shift(friday, "Diana"))));

		remember();
		publishAndAnswer(week(seenAsAnswered(blocked), shift(thursday, "Bruno"), shift(friday, "Diana")));
		assertThat(weekShown()).hasSize(2);
		assertThat(toldSince("Carla")).containsExactly("SHIFT_CANCELLED");
		assertThat(toldSince("Diana")).containsExactly("SHIFT_CANCELLED");
	}

	@Test
	@DisplayName("TC-SCRUM-202-03 a member who accepted a cover and is not the one the week shows on the slot is not taken off unseen")
	void whoAcceptedIsNotTakenOffWhenTheWeekShowsAnother() throws Exception {
		carlaAcceptsWhatDianaHolds();
		// Whichever of the two rows the week shows, the member it does not show is the one who accepted
		String shown = driver(wednesday);
		String hidden = "Diana".equals(shown) ? "Carla" : "Diana";
		jdbc.update("UPDATE cover_request SET filled_by_member_id = ? WHERE slot_id = ?", people.get(hidden),
				driverSlot(wednesday));

		JsonNode blocked = publication(send(week(seen(shown, "Bruno", "Diana"),
				shift(wednesday, "09:00", "20:00", shown), shift(thursday, "Bruno"), shift(friday, "Diana"))));

		assertThat(onShift(blocked.path("conflicts").get(0))).contains("DRIVER Carla", "DRIVER Diana");
		assertThat(confirmedOn(wednesday)).containsExactlyInAnyOrder("Carla", "Diana");
		// Not changed, the shift stops nothing
		publishAndAnswer(fridayEdited(shown, "Bruno"));
		assertThat(confirmedOn(wednesday)).containsExactlyInAnyOrder("Carla", "Diana");
	}

	@Test
	@DisplayName("A cover accepted with the times the shift had when it was asked for: the next publication corrects them and tells the member, once")
	void aCoverWithTheOldTimesIsCorrected() throws Exception {
		UUID cover = anaCannotCome();
		publishAndAnswer(week(seen(null, "Bruno", "Diana"), shift(wednesday, "09:00", "20:00", null),
				shift(thursday, "Bruno"), shift(friday, "Diana")));
		carlaAccepts(cover);
		UUID covering = driverAssignment(wednesday);
		assertThat(assignedFrom(wednesday)).isEqualTo(instant(wednesday, "08:00"));

		// From a page that still had the slot open, and then from one that shows Carla
		remember();
		for (String driver : new String[] { null, "Carla" }) {
			publishAndAnswer(week(seen(driver, "Bruno", "Diana"), shift(wednesday, "09:00", "20:00", driver),
					shift(thursday, "Bruno"), shift(friday, "Diana")));
		}

		assertThat(driverAssignment(wednesday)).isEqualTo(covering);
		assertThat(assignedFrom(wednesday)).isEqualTo(instant(wednesday, "09:00"));
		assertThat(toldSince("Carla")).containsExactly("SHIFT_TIMES_CHANGED");
		assertThat(toldSince("Bruno")).isEmpty();
	}

	// ---- AC3: the supervisor changed the same shift ----

	@Test
	@DisplayName("TC-SCRUM-202-03 a cover accepted on a shift the supervisor changed: nothing is published, nobody is told, and the answer says which shift changed and who is on it")
	void aCoverOnAChangedShiftBlocksTheWeek() throws Exception {
		String page = wednesdayAndFridayEdited("Ana");
		carlaAccepts(anaCannotCome());

		remember();
		UUID publication = send(page);

		JsonNode blocked = publication(publication);
		assertThat(blocked.path("status").asString()).isEqualTo("BLOCKED");
		assertThat(blocked.path("conflicts")).hasSize(1);
		JsonNode conflict = blocked.path("conflicts").get(0);
		assertThat(conflict.path("type").asString()).isEqualTo("SHIFT_CHANGED");
		assertThat(conflict.path("shiftKey").asString()).isEqualTo(shiftIds.get(wednesday).toString());
		assertThat(conflict.path("shiftId").asString()).isEqualTo(shiftIds.get(wednesday).toString());
		assertThat(conflict.path("dutyDate").asString()).isEqualTo(wednesday.toString());
		assertThat(onShift(conflict)).containsExactly("DRIVER Carla", "CREW_MEMBER Crew");
		assertThat(conflict.path("onShift").get(0).path("memberName").asString()).isEqualTo("Keep Carla Driver");
		// Nobody is checked for a week that can't be published
		assertThat(jdbc.queryForObject("SELECT count(*) FROM assignment WHERE publication_id = ?", Integer.class,
				publication)).isZero();

		// Nothing is published: neither this shift nor the other one the supervisor changed
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
		assertThat(startOf(wednesday)).isEqualTo(instant(wednesday, "08:00"));
		assertThat(endOf(friday)).isEqualTo(instant(friday, "20:00"));
		for (String name : people.keySet()) {
			assertThat(toldSince(name)).as(name).isEmpty();
		}
	}

	@Test
	@DisplayName("TC-SCRUM-202-03 after the supervisor has seen who is on the shift they changed, their edits are still in the draft and the week can be published")
	void onceSeenTheChangedShiftIsPublishedWithTheEdits() throws Exception {
		String page = wednesdayAndFridayEdited("Ana");
		saveDraft(page);
		carlaAccepts(anaCannotCome());
		assertThat(changed(publication(send(page)))).containsExactly(wednesday + " DRIVER Carla, CREW_MEMBER Crew");
		assertThat(OffsetDateTime.parse(draft().path("shifts").get(0).path("startsAt").asString()).toInstant())
				.isEqualTo(instant(wednesday, "09:00"));

		remember();
		publishAndAnswer(wednesdayAndFridayEdited("Carla"));
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
		assertThat(startOf(wednesday)).isEqualTo(instant(wednesday, "09:00"));
		assertThat(toldSince("Carla")).containsExactly("SHIFT_TIMES_CHANGED");
		assertThat(toldSince("Ana")).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-202-03 a swap applied on a shift the supervisor changed: the answer says who is on it now")
	void aSwapOnAChangedShiftBlocksTheWeek() throws Exception {
		String page = week(seen("Ana", "Bruno", "Diana"), shift(wednesday, "Ana"), shift(thursday, "Carla"),
				shift(friday, "Diana"));
		anaAndBrunoSwap();

		JsonNode blocked = publication(send(page));

		assertThat(changed(blocked)).containsExactly(thursday + " DRIVER Ana, CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly("Bruno", "Ana", "Diana");
	}

	@Test
	@DisplayName("TC-SCRUM-202-03 a cover accepted on a shift the supervisor deleted blocks the week; once seen, the shift can be deleted and the member is told")
	void aCoverOnADeletedShiftBlocksTheWeekOnce() throws Exception {
		carlaAccepts(anaCannotCome());

		JsonNode blocked = publication(send(week(seen("Ana", "Bruno", "Diana"), shift(thursday, "Bruno"),
				shift(friday, "Diana"))));
		assertThat(changed(blocked)).containsExactly(wednesday + " DRIVER Carla, CREW_MEMBER Crew");
		assertThat(blocked.path("conflicts").get(0).path("shiftKey").asString())
				.isEqualTo(shiftIds.get(wednesday).toString());
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");

		remember();
		publishAndAnswer(week(seen("Carla", "Bruno", "Diana"), shift(thursday, "Bruno"), shift(friday, "Diana")));
		assertThat(weekShown()).hasSize(2);
		assertThat(toldSince("Carla")).containsExactly("SHIFT_CANCELLED");
		assertThat(toldSince("Ana")).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-202-03 a member can't come to a shift the supervisor changed, and nobody accepted yet: they are not put back on it")
	void aMemberWhoCannotComeIsNotPutBack() throws Exception {
		String page = wednesdayAndFridayEdited("Ana");
		anaCannotCome();

		assertThat(changed(publication(send(page)))).containsExactly(wednesday + " CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly(NOBODY, "Bruno", "Diana");
	}

	@Test
	@DisplayName("Another publication changed who is on the shift: sent as it was before, it is not taken as unchanged, and the answer says who is on it")
	void whoAnotherPublicationPutOnTheShiftIsShown() throws Exception {
		publishAndAnswer(week(seen("Ana", "Bruno", "Diana"), shift(wednesday, "Carla"), shift(thursday, "Bruno"),
				shift(friday, "Diana")));

		// From a page that did not see that publication end: Ana is back on Wednesday, or was never taken off
		assertThat(changed(publication(send(fridayEdited("Ana", "Bruno")))))
				.containsExactly(wednesday + " DRIVER Carla, CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");

		publishAndAnswer(week(seen("Carla", "Bruno", "Diana"), shift(wednesday, "Ana"), shift(thursday, "Bruno"),
				shift(friday, "Diana")));
		assertThat(drivers()).containsExactly("Ana", "Bruno", "Diana");
	}

	@Test
	@DisplayName("A week sent while the one before is being published is compared with what that one leaves, not with what it replaces")
	void aWeekSentWhileAnotherIsPublishedSeesItsTimes() throws Exception {
		UUID later = send(week(seen("Ana", "Bruno", "Diana"), shift(wednesday, "09:00", "20:00", "Ana"),
				shift(thursday, "Bruno"), shift(friday, "Diana")));
		List<UUID> asked = jdbc.queryForList("SELECT id FROM assignment WHERE publication_id = ?", UUID.class, later);
		asked.subList(1, asked.size()).forEach(assignment -> answer(assignment, "ELIGIBLE"));
		await().atMost(Duration.ofSeconds(15)).until(() -> jdbc.queryForObject("SELECT count(*) FROM assignment "
				+ "WHERE publication_id = ? AND evaluation_state = 'PENDING'", Integer.class, later) == 1);

		CountDownLatch published = new CountDownLatch(1);
		CompletableFuture<Void> publishing = CompletableFuture.runAsync(() -> transactions.executeWithoutResult(tx -> {
			publications.onEvaluated(asked.getFirst(), "ELIGIBLE", List.of(), List.of(), "REGRAS_V6", Instant.now(),
					UUID.randomUUID());
			published.countDown();
			// Stored only once the next publication waits for it
			await().atMost(Duration.ofSeconds(15)).until(this::waitingForALock);
		}));
		assertThat(published.await(15, TimeUnit.SECONDS)).isTrue();
		// The supervisor puts Wednesday back to the times it had
		publishAndAnswer(week(seen("Ana", "Bruno", "Diana"), shift(wednesday, "Ana"), shift(thursday, "Bruno"),
				shift(friday, "Diana")));
		publishing.get(30, TimeUnit.SECONDS);

		assertThat(statusOf(later)).isEqualTo("PUBLISHED");
		assertThat(startOf(wednesday)).isEqualTo(instant(wednesday, "08:00"));
		assertThat(assignedFrom(wednesday)).isEqualTo(instant(wednesday, "08:00"));
	}

	// ---- AC4: accepted while the publication is being checked ----

	@Test
	@DisplayName("TC-SCRUM-202-04 a cover accepted while the week is being checked is kept, even when the member who can't come is refused by the rules")
	void aCoverAcceptedWhileCheckingIsKept() throws Exception {
		UUID publication = send(fridayEdited("Ana", "Bruno"));
		carlaAccepts(anaCannotCome());

		remember();
		jdbc.queryForList("SELECT id FROM assignment WHERE publication_id = ? AND member_id <> ?", UUID.class,
				publication, people.get("Ana")).forEach(assignment -> answer(assignment, "ELIGIBLE"));
		answer(jdbc.queryForObject("SELECT id FROM assignment WHERE publication_id = ? AND member_id = ?", UUID.class,
				publication, people.get("Ana")), "INELIGIBLE", "RN06");

		assertThat(finished(publication).path("status").asString()).isEqualTo("PUBLISHED");
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
		assertThat(toldSince("Ana")).isEmpty();
		assertThat(toldSince("Carla")).isEmpty();
		assertThat(toldSince("Diana")).containsExactly("SHIFT_TIMES_CHANGED");
	}

	@Test
	@DisplayName("TC-SCRUM-202-04 a swap accepted while the week is being checked is kept")
	void aSwapAcceptedWhileCheckingIsKept() throws Exception {
		UUID publication = send(fridayEdited("Ana", "Bruno"));
		anaAndBrunoSwap();

		remember();
		everyoneEligible(publication);

		assertThat(finished(publication).path("status").asString()).isEqualTo("PUBLISHED");
		assertThat(drivers()).containsExactly("Bruno", "Ana", "Diana");
		assertThat(toldSince("Ana")).isEmpty();
		assertThat(toldSince("Bruno")).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-202-04 a cover accepted while the week is being checked, on a shift the supervisor changed: nothing is published and the answer says who is on it")
	void aCoverAcceptedWhileCheckingOnAChangedShiftBlocksTheWeek() throws Exception {
		UUID publication = send(week(seen("Ana", "Bruno", "Diana"), shift(wednesday, "09:00", "20:00", "Ana"),
				shift(thursday, "Bruno"), shift(friday, "Diana")));
		assertThat(publication(publication).path("status").asString()).isEqualTo("CHECKING");
		carlaAccepts(anaCannotCome());

		remember();
		everyoneEligible(publication);

		assertThat(changed(finished(publication))).containsExactly(wednesday + " DRIVER Carla, CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
		assertThat(startOf(wednesday)).isEqualTo(instant(wednesday, "08:00"));
		assertThat(toldSince("Carla")).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-202-04 an acceptance being stored at the moment the last check arrives is not lost")
	void anAcceptanceBeingStoredWhenTheLastCheckArrivesIsNotLost() throws Exception {
		UUID cover = anaCannotCome();
		offered(cover, "Carla");
		UUID publication = send(week(seen(null, "Bruno", "Diana"), shift(wednesday, "09:00", "20:00", "Bruno"),
				shift(thursday, "Bruno"), shift(friday, "Diana")));

		CountDownLatch accepted = new CountDownLatch(1);
		CompletableFuture<Void> accepting = CompletableFuture.runAsync(() -> transactions.executeWithoutResult(tx -> {
			accepts.accept(cover, people.get("Carla"));
			accepted.countDown();
			// Stored only once the publication waits for it, or has gone ahead without it
			await().atMost(Duration.ofSeconds(15)).until(() -> waitingForALock() || !"CHECKING".equals(statusOf(publication)));
		}));
		assertThat(accepted.await(15, TimeUnit.SECONDS)).isTrue();
		everyoneEligible(publication);
		accepting.get(30, TimeUnit.SECONDS);

		assertThat(changed(finished(publication))).containsExactly(wednesday + " DRIVER Carla, CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
	}

	@Test
	@DisplayName("TC-SCRUM-202-04 a member who accepts while being checked for another shift of the week was checked without it: they are checked again on the next publication")
	void aMemberWhoAcceptsWhileCheckedForAnotherShiftIsCheckedAgain() throws Exception {
		// The supervisor puts Carla on Friday; while she is checked, she accepts to cover Wednesday
		String page = week(seen("Ana", "Bruno", "Diana"), shift(wednesday, "Ana"), shift(thursday, "Bruno"),
				shift(friday, "Carla"));
		UUID publication = send(page);
		carlaAccepts(anaCannotCome());
		everyoneEligible(publication);

		JsonNode blocked = finished(publication);
		assertThat(blocked.path("status").asString()).isEqualTo("BLOCKED");
		assertThat(blocked.path("conflicts")).hasSize(1);
		assertThat(blocked.path("conflicts").get(0).path("type").asString()).isEqualTo("NOT_CHECKED");
		assertThat(blocked.path("conflicts").get(0).path("memberId").asString()).isEqualTo(people.get("Carla").toString());
		assertThat(blocked.path("conflicts").get(0).path("dutyDate").asString()).isEqualTo(friday.toString());
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");

		// The same page again: Carla is now checked for Friday with Wednesday, and keeps both
		UUID again = send(page);
		UUID onFriday = jdbc.queryForObject("SELECT id FROM assignment WHERE publication_id = ? AND member_id = ? "
				+ "AND piquete_id = ?", UUID.class, again, people.get("Carla"), shiftIds.get(friday));
		assertThat(objectMapper.readTree(pedidoOf(onFriday)).path("candidate").path("otherAssignments")).hasSize(1);
		everyoneEligible(again);
		assertThat(finished(again).path("status").asString()).isEqualTo("PUBLISHED");
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Carla");
	}

	// ---- AC5: the supervisor has seen who accepted ----

	@Test
	@DisplayName("TC-SCRUM-202-05 the supervisor sees who accepted, takes them off and publishes: it is applied and the member is told")
	void whoAcceptedCanBeTakenOffOnceSeen() throws Exception {
		carlaAccepts(anaCannotCome());

		remember();
		publishAndAnswer(week(seen("Carla", "Bruno", "Diana"), shift(wednesday, null), shift(thursday, "Bruno"),
				shift(friday, "Diana")));

		assertThat(drivers()).containsExactly(NOBODY, "Bruno", "Diana");
		assertThat(toldSince("Carla")).containsExactly("REMOVED_FROM_SHIFT");
		assertThat(toldSince("Bruno")).isEmpty();
	}

	// ---- SCRUM-86: a member assigned directly ----

	@Test
	@DisplayName("TC-SCRUM-86-03 publishing again keeps a member assigned although they are away, on the same slot; not once the shift changes")
	void anOverrideHoldsWhileTheShiftIsTheSame() throws Exception {
		assignedDirectly("Carla", "RN06");
		UUID slot = driverSlot(wednesday);

		// Diana is added to the shift before Carla
		String twoDrivers = shift(wednesday, "Carla").replaceFirst("(\"DRIVER\",\"count\":)1", "$12").replace("\"assigned\":[",
				"\"assigned\":[{\"role\":\"DRIVER\",\"memberId\":\"" + people.get("Diana") + "\"},");
		UUID again = send(week(seen("Carla", "Bruno", "Diana"), twoDrivers, shift(thursday, "Bruno"), shift(friday, "Diana")));
		refusedOnly(again, "Carla", "RN06");
		assertThat(finished(again).path("status").asString()).isEqualTo("PUBLISHED");
		assertThat(jdbc.queryForObject("SELECT member_id FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'",
				UUID.class, slot)).isEqualTo(people.get("Carla"));

		// The same shift an hour later is another shift: they never agreed to that one
		UUID later = send(week(null, shift(wednesday, "09:00", "20:00", "Carla"), shift(thursday, "Bruno"),
				shift(friday, "Diana")));
		refusedOnly(later, "Carla", "RN06");
		assertThat(finished(later).path("status").asString()).isEqualTo("BLOCKED");
	}

	@Test
	@DisplayName("TC-SCRUM-86-04 publishing again accepts the weekly hours overridden, on every shift of the member that week, and only that rule")
	void anOverrideOfTheWeeklyHoursHoldsForTheWeek() throws Exception {
		assignedDirectly("Diana", "RN12");
		String page = week(seen("Diana", "Bruno", "Diana"), shift(wednesday, "Diana"), shift(thursday, "Bruno"),
				shift(friday, "Diana"));

		UUID again = send(page);
		refusedOnly(again, "Diana", "RN12");
		assertThat(finished(again).path("status").asString()).isEqualTo("PUBLISHED");
		assertThat(drivers()).containsExactly("Diana", "Bruno", "Diana");

		UUID away = send(page);
		refusedOnly(away, "Diana", "RN06");
		assertThat(finished(away).path("status").asString()).isEqualTo("BLOCKED");
		UUID nobodyOverrode = send(page);
		refusedOnly(nobodyOverrode, "Bruno", "RN12");
		assertThat(finished(nobodyOverrode).path("status").asString()).isEqualTo("BLOCKED");
	}

	// The record of a cover, as POST /assign leaves it (DirectAssignmentIT)
	private void assignedDirectly(String name, String rule) throws Exception {
		UUID cover = anaCannotCome();
		offered(cover, name);
		mockMvc.perform(post("/api/v1/cover-requests/" + cover + "/accept").header(HttpHeaders.AUTHORIZATION, token(name)))
				.andExpect(status().isOk());
		jdbc.update("""
				INSERT INTO exceptional_assignment (id, cover_request_id, piquete_id, slot_id, member_id, starts_at, ends_at,
				overridden_rules, reason, assigned_by, assigned_at, engine_version)
				SELECT gen_random_uuid(), id, piquete_id, slot_id, filled_by_member_id, starts_at, ends_at, ?, 'Nobody else', ?,
				now(), 'REGRAS_V7' FROM cover_request WHERE id = ?""", rule, MockTokens.SUPERVISOR_ID, cover);
	}

	private void refusedOnly(UUID publication, String name, String rule) {
		jdbc.queryForList("SELECT id FROM assignment WHERE publication_id = ? AND member_id <> ?", UUID.class, publication,
				people.get(name)).forEach(assignment -> answer(assignment, "ELIGIBLE"));
		jdbc.queryForList("SELECT id FROM assignment WHERE publication_id = ? AND member_id = ?", UUID.class, publication,
				people.get(name)).forEach(assignment -> answer(assignment, "INELIGIBLE", List.of(rule), List.of(rule)));
	}

	// ---- An old page, which does not say what the supervisor saw ----

	@Test
	@DisplayName("TC-SCRUM-202-01 a page from before SCRUM-202 undoes no cover: nothing is published while it would take off the member who accepted")
	void anOldPageUndoesNoCover() throws Exception {
		carlaAccepts(anaCannotCome());

		JsonNode blocked = publication(send(week(null, shift(wednesday, "Ana"), shift(thursday, "Bruno"),
				shift(friday, "08:00", "21:00", "Diana"))));
		assertThat(changed(blocked)).containsExactly(wednesday + " DRIVER Carla, CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");

		// Nor when it deletes the shift, nor when it had the slot open
		assertThat(changed(publication(send(week(null, shift(thursday, "Bruno"), shift(friday, "Diana"))))))
				.hasSize(1);
		assertThat(changed(publication(send(week(null, shift(wednesday, null), shift(thursday, "Bruno"),
				shift(friday, "Diana")))))).hasSize(1);
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");

		// Opened again it has Carla on the shift, and publishes as before
		publishAndAnswer(week(null, shift(wednesday, "09:00", "20:00", "Carla"), shift(thursday, "Bruno"),
				shift(friday, "Carla")));
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Carla");
	}

	@Test
	@DisplayName("TC-SCRUM-202-01 a page from before SCRUM-202 undoes no cover either after the shift was published again with the member who accepted")
	void anOldPageUndoesNoCoverPublishedAgain() throws Exception {
		carlaAccepts(anaCannotCome());
		publishAndAnswer(wednesdayAndFridayEdited("Carla"));

		assertThat(changed(publication(send(week(null, shift(wednesday, "Ana"), shift(thursday, "Bruno"),
				shift(friday, "Diana")))))).containsExactly(wednesday + " DRIVER Carla, CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
	}

	@Test
	@DisplayName("TC-SCRUM-202-02 a page from before SCRUM-202 undoes no swap of two roles of the same shift")
	void anOldPageUndoesNoSwapWithinAShift() throws Exception {
		for (String name : List.of("Eva", "Filipe")) {
			people.put(name, member("Keep " + name + " Both", "DRIVER", "CREW_MEMBER"));
		}
		String page = week(null,
				shift(wednesday, "Eva").replace(people.get("Crew").toString(), people.get("Filipe").toString()),
				shift(thursday, "Bruno"), shift(friday, "Diana"));
		publishAndAnswer(page);
		accepts(asks("Eva", slot(wednesday, "DRIVER"), slot(wednesday, "CREW_MEMBER")), "Filipe");
		await().atMost(Duration.ofSeconds(15)).until(() -> "Filipe".equals(driver(wednesday)));

		assertThat(changed(publication(send(page)))).containsExactly(wednesday + " DRIVER Filipe, CREW_MEMBER Eva");
		assertThat(driver(wednesday)).isEqualTo("Filipe");
	}

	@Test
	@DisplayName("TC-SCRUM-202-02 a page from before SCRUM-202 undoes no swap, not even one accepted while the week is being checked")
	void anOldPageUndoesNoSwap() throws Exception {
		String page = week(null, shift(wednesday, "09:00", "20:00", "Ana"), shift(thursday, "Bruno"),
				shift(friday, "08:00", "21:00", "Diana"));
		UUID publication = send(page);
		assertThat(publication(publication).path("status").asString()).isEqualTo("CHECKING");
		anaAndBrunoSwap();
		everyoneEligible(publication);

		assertThat(changed(finished(publication))).containsExactly(wednesday + " DRIVER Bruno, CREW_MEMBER Crew");
		assertThat(changed(publication(send(page)))).containsExactlyInAnyOrder(
				wednesday + " DRIVER Bruno, CREW_MEMBER Crew", thursday + " DRIVER Ana, CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly("Bruno", "Ana", "Diana");
	}

	@Test
	@DisplayName("TC-SCRUM-202-04 a publication stored before SCRUM-202 and still being checked undoes no cover")
	void aPublicationStoredBeforeUndoesNoCover() throws Exception {
		UUID publication = send(fridayEdited("Ana", "Bruno"));
		ObjectNode plan = (ObjectNode) objectMapper.readTree(jdbc.queryForObject(
				"SELECT plan FROM week_publication WHERE id = ?", String.class, publication));
		plan.remove(List.of("seen", "kept"));
		assertThat(plan.propertyNames()).containsExactlyInAnyOrder("shifts", "deleted");
		jdbc.update("UPDATE week_publication SET plan = ? WHERE id = ?", plan.toString(), publication);
		carlaAccepts(anaCannotCome());
		everyoneEligible(publication);

		assertThat(changed(finished(publication))).containsExactly(wednesday + " DRIVER Carla, CREW_MEMBER Crew");
		assertThat(drivers()).containsExactly("Carla", "Bruno", "Diana");
	}

	// ---- What the people do ----

	private UUID anaCannotCome() throws Exception {
		UUID slot = driverSlot(wednesday);
		mockMvc.perform(post("/api/v1/slots/" + slot + "/presence").header(HttpHeaders.AUTHORIZATION, token("Ana"))
						.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"CANNOT_COME\"}"))
				.andExpect(status().isAccepted());
		return jdbc.queryForObject("SELECT id FROM cover_request WHERE slot_id = ?", UUID.class, slot);
	}

	private void offered(UUID cover, String name) {
		UUID offer = offersOf(cover).get(people.get(name));
		answer(offer, "ELIGIBLE");
		await().atMost(Duration.ofSeconds(15)).until(() -> "OFFERED".equals(offerStatus(offer)));
	}

	private void carlaAccepts(UUID cover) throws Exception {
		offered(cover, "Carla");
		mockMvc.perform(post("/api/v1/cover-requests/" + cover + "/accept").header(HttpHeaders.AUTHORIZATION, token("Carla")))
				.andExpect(status().isOk());
		assertThat(driver(wednesday)).isEqualTo("Carla");
	}

	/**
	 * Two members on a slot, as data from before SCRUM-205 can have: the supervisor put Diana on the slot Ana left, its
	 * cover request stayed open, and Carla accepted it.
	 */
	private void carlaAcceptsWhatDianaHolds() throws Exception {
		UUID cover = anaCannotCome();
		offered(cover, "Carla");
		publishAndAnswer(week(seen(null, "Bruno", "Diana"), shift(wednesday, "Diana"), shift(thursday, "Bruno"),
				shift(friday, "Diana")));
		jdbc.update("UPDATE cover_request SET status = 'FILLED', filled_by_member_id = ?, filled_at = now() WHERE id = ?",
				people.get("Carla"), cover);
		transactions.executeWithoutResult(tx -> assignments.save(Assignment.ofCover(
				coverRequests.findById(cover).orElseThrow(),
				coverOffers.findByCoverRequestIdAndMemberId(cover, people.get("Carla")).orElseThrow(), Instant.now())));
		assertThat(confirmedOn(wednesday)).containsExactlyInAnyOrder("Carla", "Diana");
	}

	private UUID asks(String requester, UUID slot, UUID colleagueSlot) throws Exception {
		String created = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(requester))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(slot, colleagueSlot)))
				.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
		return UUID.fromString(objectMapper.readTree(created).path("id").asString());
	}

	/** The colleague accepts, and both are eligible for the shift they take: the swap is then applied (SCRUM-187). */
	private void accepts(UUID swap, String colleague) throws Exception {
		mockMvc.perform(post("/api/v1/swaps/" + swap + "/accept").header(HttpHeaders.AUTHORIZATION, token(colleague)))
				.andExpect(status().isAccepted());
		jdbc.queryForList("SELECT id FROM swap_check WHERE swap_request_id = ?", UUID.class, swap)
				.forEach(check -> answer(check, "ELIGIBLE"));
	}

	private UUID anaAsksBruno() throws Exception {
		return asks("Ana", driverSlot(wednesday), driverSlot(thursday));
	}

	private void brunoAccepts(UUID swap) throws Exception {
		accepts(swap, "Bruno");
		await().atMost(Duration.ofSeconds(15)).until(() -> "Bruno".equals(driver(wednesday)));
		assertThat(driver(thursday)).isEqualTo("Ana");
	}

	private void anaAndBrunoSwap() throws Exception {
		brunoAccepts(anaAsksBruno());
	}

	// ---- The week as the supervisor's page sends it ----

	/** Opened with these two on Wednesday and Thursday; the supervisor changed only Friday, which ends an hour later. */
	private String fridayEdited(String onWednesday, String onThursday) {
		return week(seen(onWednesday, onThursday, "Diana"), shift(wednesday, onWednesday), shift(thursday, onThursday),
				shift(friday, "08:00", "21:00", "Diana"));
	}

	/** Opened with this driver on Wednesday; the supervisor starts it an hour later and ends Friday an hour later. */
	private String wednesdayAndFridayEdited(String onWednesday) {
		return week(seen(onWednesday, "Bruno", "Diana"), shift(wednesday, "09:00", "20:00", onWednesday),
				shift(thursday, "Bruno"), shift(friday, "08:00", "21:00", "Diana"));
	}

	private String week(String seen, String... shifts) {
		return "{\"week\":\"%s\",\"shifts\":[%s]%s}".formatted(week, String.join(",", shifts),
				seen == null ? "" : ",\"seen\":" + seen);
	}

	/** Who the supervisor last saw driving on Wednesday, Thursday and Friday. */
	private String seen(String... drivers) {
		List<LocalDate> days = List.of(wednesday, thursday, friday);
		return Stream.iterate(0, day -> day < drivers.length, day -> day + 1)
				.map(day -> "{\"shiftId\":\"%s\",\"assigned\":[%s]}".formatted(shiftIds.get(days.get(day)),
						assigned(drivers[day])))
				.collect(Collectors.joining(",", "[", "]"));
	}

	/** As the page does after the answer: on Wednesday, everyone the answer said is on it. */
	private String seenAsAnswered(JsonNode blocked) {
		List<String> onIt = new ArrayList<>();
		blocked.path("conflicts").get(0).path("onShift").forEach(each -> onIt.add("{\"role\":\"%s\",\"memberId\":\"%s\"}"
				.formatted(each.path("role").asString(), each.path("memberId").asString())));
		return "[{\"shiftId\":\"%s\",\"assigned\":[%s]},{\"shiftId\":\"%s\",\"assigned\":[%s]},{\"shiftId\":\"%s\",\"assigned\":[%s]}]"
				.formatted(shiftIds.get(wednesday), String.join(",", onIt), shiftIds.get(thursday), assigned("Bruno"),
						shiftIds.get(friday), assigned("Diana"));
	}

	private String shift(LocalDate day, String driver) {
		return shift(day, "08:00", "20:00", driver);
	}

	private String shift(LocalDate day, String start, String end, String driver) {
		UUID id = shiftIds.get(day);
		return """
				{"key":"%s","id":%s,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s",
				 "crew":[{"role":"DRIVER","count":1},{"role":"CREW_MEMBER","count":1}],"assigned":[%s]}"""
				.formatted(id == null ? "new-" + day : id, id == null ? "null" : "\"" + id + "\"", day, at(day, start),
						at(day, end), assigned(driver));
	}

	private String assigned(String driver) {
		String crew = "{\"role\":\"CREW_MEMBER\",\"memberId\":\"%s\"}".formatted(people.get("Crew"));
		return driver == null ? crew
				: "{\"role\":\"DRIVER\",\"memberId\":\"%s\"},%s".formatted(people.get(driver), crew);
	}

	private static String at(LocalDate day, String time) {
		return ZonedDateTime.of(day, LocalTime.parse(time), LISBON).toOffsetDateTime().toString();
	}

	private static String instant(LocalDate day, String time) {
		return ZonedDateTime.of(day, LocalTime.parse(time), LISBON).toInstant().toString();
	}

	private void saveDraft(String body) throws Exception {
		mockMvc.perform(put("/api/v1/schedule-drafts/" + week).header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor())
				.contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isOk());
	}

	private JsonNode draft() throws Exception {
		return objectMapper.readTree(mockMvc.perform(get("/api/v1/schedule-drafts/" + week)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
	}

	private UUID send(String body) throws Exception {
		return UUID.fromString(objectMapper.readTree(mockMvc.perform(post("/api/v1/schedule-publications")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()).contentType(MediaType.APPLICATION_JSON)
						.content(body)).andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString())
				.path("id").asString());
	}

	private void publishAndAnswer(String body) throws Exception {
		UUID publication = send(body);
		everyoneEligible(publication);
		assertThat(finished(publication).path("status").asString()).isEqualTo("PUBLISHED");
	}

	// ---- The publication ----

	private void everyoneEligible(UUID publication) {
		jdbc.queryForList("SELECT id FROM assignment WHERE publication_id = ?", UUID.class, publication)
				.forEach(assignment -> answer(assignment, "ELIGIBLE"));
	}

	private String statusOf(UUID publication) {
		return jdbc.queryForObject("SELECT status FROM week_publication WHERE id = ?", String.class, publication);
	}

	/** As the PWA reads it, and as the spec says. */
	private JsonNode publication(UUID id) throws Exception {
		String body = mockMvc.perform(get("/api/v1/schedule-publications/" + id)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		assertThat(Contracts.responseErrors("GET", "/api/v1/schedule-publications/{id}", 200, "application/json", body))
				.isEmpty();
		return objectMapper.readTree(body);
	}

	private JsonNode finished(UUID id) throws Exception {
		await().atMost(Duration.ofSeconds(20)).until(() -> !"CHECKING".equals(statusOf(id)));
		return publication(id);
	}

	/** The shifts that changed, when nothing else is wrong with the week: the day and who is on it now. */
	private List<String> changed(JsonNode publication) {
		assertThat(publication.path("status").asString()).isEqualTo("BLOCKED");
		List<String> found = new ArrayList<>();
		publication.path("conflicts").forEach(conflict -> {
			assertThat(conflict.path("type").asString()).isEqualTo("SHIFT_CHANGED");
			found.add(conflict.path("dutyDate").asString() + " " + String.join(", ", onShift(conflict)));
		});
		return found;
	}

	private List<String> onShift(JsonNode conflict) {
		List<String> found = new ArrayList<>();
		conflict.path("onShift").forEach(each -> found.add(each.path("role").asString() + " "
				+ nameOf(each.path("memberId").asString())));
		return found;
	}

	private Boolean waitingForALock() {
		return jdbc.queryForObject("SELECT count(*) > 0 FROM pg_stat_activity WHERE wait_event_type = 'Lock'",
				Boolean.class);
	}

	// ---- What can be seen afterwards ----

	private JsonNode weekShown() throws Exception {
		return objectMapper.readTree(mockMvc.perform(get("/api/v1/piquetes").param("week", week)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
	}

	private JsonNode shown(LocalDate day) throws Exception {
		for (JsonNode shift : weekShown()) {
			if (shift.path("dutyDate").asString().equals(day.toString())) {
				return shift;
			}
		}
		throw new AssertionError("no shift on " + day);
	}

	private JsonNode slotShown(LocalDate day, String role) throws Exception {
		for (JsonNode slot : shown(day).path("slots")) {
			if (role.equals(slot.path("role").asString())) {
				return slot;
			}
		}
		throw new AssertionError("no " + role + " slot on " + day);
	}

	private UUID slot(LocalDate day, String role) throws Exception {
		return UUID.fromString(slotShown(day, role).path("id").asString());
	}

	private UUID driverSlot(LocalDate day) throws Exception {
		return slot(day, "DRIVER");
	}

	/** Everyone confirmed on the day's driver slot: the week shows only one of them. */
	private List<String> confirmedOn(LocalDate day) throws Exception {
		return jdbc.queryForList("SELECT member_id FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'", UUID.class,
				driverSlot(day)).stream().map(member -> nameOf(member.toString())).toList();
	}

	/** The one confirmed holder of the day's driver slot. */
	private UUID driverAssignment(LocalDate day) throws Exception {
		return jdbc.queryForObject("SELECT id FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'", UUID.class,
				driverSlot(day));
	}

	/** When the driver is expected, as their own shifts and the checks of their other shifts have it. */
	private String assignedFrom(LocalDate day) throws Exception {
		return jdbc.queryForObject("SELECT starts_at FROM assignment WHERE id = ?", Timestamp.class, driverAssignment(day))
				.toInstant().toString();
	}

	private String startOf(LocalDate day) throws Exception {
		return shown(day).path("startsAt").asString();
	}

	private String endOf(LocalDate day) throws Exception {
		return shown(day).path("endsAt").asString();
	}

	private String driver(LocalDate day) throws Exception {
		return nameOf(slotShown(day, "DRIVER").path("memberId").asString(""));
	}

	private List<String> drivers() throws Exception {
		return List.of(driver(wednesday), driver(thursday), driver(friday));
	}

	private String nameOf(String memberId) {
		return people.entrySet().stream().filter(each -> each.getValue().toString().equals(memberId)).map(Map.Entry::getKey)
				.findFirst().orElse(NOBODY);
	}

	private String token(String name) {
		return MockTokens.bearer(people.get(name), "MEMBER");
	}

	/** The types of the member's notifications, oldest first. */
	private List<String> told(String name) throws Exception {
		List<String> types = new ArrayList<>();
		objectMapper.readTree(mockMvc.perform(get("/api/v1/notifications").header(HttpHeaders.AUTHORIZATION, token(name)))
						.andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
				.forEach(each -> types.add(each.path("type").asString()));
		return types.reversed();
	}

	private void remember() throws Exception {
		for (String name : people.keySet()) {
			toldBefore.put(name, told(name).size());
		}
	}

	private List<String> toldSince(String name) throws Exception {
		List<String> now = told(name);
		return now.subList(toldBefore.get(name), now.size());
	}
}
