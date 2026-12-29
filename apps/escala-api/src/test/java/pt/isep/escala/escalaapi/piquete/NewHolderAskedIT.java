package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.temporal.IsoFields;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.notification.Notifications;
import tools.jackson.databind.JsonNode;

/**
 * SCRUM-222: nobody loses a shift without having been asked whether they come. The answer and the question belong to
 * the member on the slot: they do not pass to the next one in a swap or in a week published again. The two jobs run
 * with a stopped clock, and the worker is replaced by its answers. Synthetic data only.
 */
class NewHolderAskedIT extends CoverITSupport {

	/**
	 * Over five years ahead: the jobs look at every shift in their window, and no other test has one there. Each test
	 * takes two weeks, with the shift given in a swap on the second.
	 */
	private static final AtomicInteger NEXT_WEEK = new AtomicInteger(270);

	private static final String COMING = "COMING";
	private static final String NOT_ANSWERED = "UNCONFIRMED";

	@Autowired
	SlotRepository slots;

	@Autowired
	Notifications notifications;

	private LocalDate wednesday;
	private Instant start;
	private Instant end;
	private UUID ana;
	private UUID bruno;

	@BeforeEach
	void aWeekOfItsOwn() throws Exception {
		wednesday = LocalDate.now(LISBON).plusWeeks(NEXT_WEEK.getAndAdd(2))
				.with(TemporalAdjusters.nextOrSame(DayOfWeek.WEDNESDAY));
		start = lisbon("08:00");
		end = lisbon("20:00");
		ana = member("Asked Ana", "DRIVER", "CREW_MEMBER");
		bruno = member("Asked Bruno", "DRIVER", "CREW_MEMBER");
	}

	// ---- A swap ----

	@ParameterizedTest(name = "the member before them answered: {0}")
	@ValueSource(booleans = { false, true })
	@DisplayName("TC-SCRUM-222-01 a swap after the question was sent: the new member is asked, the answer of the member before them does not count, and who answers keeps the shift after the deadline")
	void theNewMemberOfASwapIsAsked(boolean answered) throws Exception {
		Slot wanted = held(ana, start, end);
		Slot given = held(bruno, start.plus(Duration.ofDays(7)), end.plus(Duration.ofDays(7)));
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		assertThat(questionsTo(ana)).containsExactly(wanted.getId());
		if (answered) {
			says(ana, wanted.getId(), COMING);
		}

		accepted(swapAsked(ana, wanted, bruno, given), bruno);
		await().atMost(Duration.ofSeconds(15)).until(() -> bruno.equals(holderOf(wanted.getId())));

		assertThat(seenBySupervisor(bruno)).isEqualTo(NOT_ANSWERED);
		jobsAt(hoursBefore(20)).dispatchDuePrompts();
		assertThat(questionsTo(bruno)).containsExactly(wanted.getId());
		says(bruno, wanted.getId(), COMING);
		assertThat(jobsAt(hoursBefore(4)).expireUnanswered()).isEmpty();
		assertThat(holderOf(wanted.getId())).isEqualTo(bruno);
		assertThat(seenBySupervisor(bruno)).isEqualTo(COMING);
	}

	@Test
	@DisplayName("TC-SCRUM-222-02 a swap the supervisor approves after the question was sent: the new member is asked, and loses the shift only when they do not answer")
	void theNewMemberOfAnApprovedSwapIsAsked() throws Exception {
		Slot wanted = held(ana, start, end);
		Slot given = held(bruno, start.plus(Duration.ofDays(7)), end.plus(Duration.ofDays(7)));
		approval(true);
		try {
			UUID swap = swapAsked(ana, wanted, bruno, given);
			accepted(swap, bruno);
			await().atMost(Duration.ofSeconds(15)).until(() -> "AWAITING_APPROVAL".equals(jdbc.queryForObject(
					"SELECT status FROM swap_request WHERE id = ?", String.class, swap)));
			jobsAt(hoursBefore(24)).dispatchDuePrompts();
			says(ana, wanted.getId(), COMING);

			mockMvc.perform(post("/api/v1/swaps/" + swap + "/approve")
					.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor())).andExpect(status().isOk());
		} finally {
			approval(false);
		}

		assertThat(holderOf(wanted.getId())).isEqualTo(bruno);
		assertThat(seenBySupervisor(bruno)).isEqualTo(NOT_ANSWERED);
		jobsAt(hoursBefore(20)).dispatchDuePrompts();
		assertThat(questionsTo(bruno)).containsExactly(wanted.getId());
		assertThat(jobsAt(hoursBefore(5)).expireUnanswered()).isEmpty();
		assertThat(jobsAt(hoursBefore(4)).expireUnanswered()).containsExactly(wanted.getId());
	}

	@Test
	@DisplayName("TC-SCRUM-222-03 a swap after the deadline to answer: the new member is asked, and does not lose the shift for not answering")
	void aSwapAfterTheDeadlineTakesTheShiftFromNobody() throws Exception {
		Slot wanted = held(ana, start, end);
		Slot given = held(bruno, start.plus(Duration.ofDays(7)), end.plus(Duration.ofDays(7)));
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		says(ana, wanted.getId(), COMING);
		assertThat(jobsAt(hoursBefore(4)).expireUnanswered()).isEmpty();

		accepted(swapAsked(ana, wanted, bruno, given), bruno);
		await().atMost(Duration.ofSeconds(15)).until(() -> bruno.equals(holderOf(wanted.getId())));

		assertThat(jobsAt(hoursBefore(3)).expireUnanswered()).as("before the question goes out").isEmpty();
		jobsAt(hoursBefore(3)).dispatchDuePrompts();
		assertThat(questionsTo(bruno)).containsExactly(wanted.getId());
		assertThat(seenBySupervisor(bruno)).isEqualTo(NOT_ANSWERED);
		assertThat(jobsAt(hoursBefore(2)).expireUnanswered()).isEmpty();
		assertThat(jobsAt(start.minusSeconds(1)).expireUnanswered()).isEmpty();
		assertThat(holderOf(wanted.getId())).isEqualTo(bruno);
	}

	@Test
	@DisplayName("TC-SCRUM-222-04 two members of the same shift swap their roles: each keeps their own answer, and nobody is asked twice")
	void aSwapOfRolesOnOneShiftKeepsEachAnswer() throws Exception {
		published(shift(null, "20:00", driver(ana), crew(bruno)));
		UUID driving = slotOf(ana);
		UUID onCrew = slotOf(bruno);
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		says(ana, driving, COMING);

		accepted(swapAsked(ana, slots.findById(driving).orElseThrow(), bruno, slots.findById(onCrew).orElseThrow()), bruno);
		await().atMost(Duration.ofSeconds(15)).until(() -> bruno.equals(holderOf(driving)));

		eachKeepsTheirOwnAnswer();
	}

	// ---- A week published again ----

	@Test
	@DisplayName("TC-SCRUM-222-05 a week published again gives two members of a shift the slot of each other: each keeps their own answer, and who said that they come keeps the shift after the deadline")
	void whoStaysOnTheShiftKeepsTheirAnswer() throws Exception {
		published(shift(null, "20:00", crew(ana), crew(bruno)));
		UUID anaBefore = slotOf(ana);
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		says(ana, anaBefore, COMING);

		// The slots, by ID, go to the members in the order sent: here each one gets the slot of the other
		boolean anaIsFirst = anaBefore.compareTo(slotOf(bruno)) < 0;
		published(anaIsFirst ? shift(shiftId(), "21:00", crew(bruno), crew(ana))
				: shift(shiftId(), "21:00", crew(ana), crew(bruno)));

		assertThat(slotOf(ana)).isNotEqualTo(anaBefore);
		eachKeepsTheirOwnAnswer();
	}

	@Test
	@DisplayName("TC-SCRUM-222-05 a week published again gives two members of a shift the role of each other: each keeps their own answer")
	void whoGetsAnotherRoleOnTheShiftKeepsTheirAnswer() throws Exception {
		published(shift(null, "20:00", driver(ana), crew(bruno)));
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		says(ana, slotOf(ana), COMING);

		published(shift(shiftId(), "20:00", driver(bruno), crew(ana)));

		eachKeepsTheirOwnAnswer();
	}

	@ParameterizedTest(name = "the member before them: {0}")
	@ValueSource(strings = { COMING, "CANNOT_COME", "NO_ANSWER" })
	@DisplayName("TC-SCRUM-222-06 a week published again puts another member on a slot: they are asked, whatever the member before them answered")
	void theNewMemberOfAPublicationIsAsked(String before) throws Exception {
		published(shift(null, "20:00", crew(ana)));
		UUID slot = slotOf(ana);
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		if ("NO_ANSWER".equals(before)) {
			assertThat(jobsAt(hoursBefore(4)).expireUnanswered()).containsExactly(slot);
		} else {
			says(ana, slot, before);
		}

		published(shift(shiftId(), "20:00", crew(bruno)));

		assertThat(slotOf(bruno)).isEqualTo(slot);
		assertThat(seenBySupervisor(bruno)).isEqualTo(NOT_ANSWERED);
		jobsAt(hoursBefore(3)).dispatchDuePrompts();
		assertThat(questionsTo(bruno)).containsExactly(slot);
		assertThat(jobsAt(hoursBefore(2)).expireUnanswered()).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-222-06 a member who could not come is put back on the shift: they are asked again")
	void whoIsPutBackIsAskedAgain() throws Exception {
		published(shift(null, "20:00", crew(ana)));
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		says(ana, slotOf(ana), "CANNOT_COME");

		published(shift(shiftId(), "20:00", crew(ana)));

		assertThat(seenBySupervisor(ana)).isEqualTo(NOT_ANSWERED);
		jobsAt(hoursBefore(20)).dispatchDuePrompts();
		assertThat(questionsTo(ana)).containsExactly(slotOf(ana), slotOf(ana));
	}

	@Test
	@DisplayName("TC-SCRUM-222-06 two members were on one slot, and it does not say which of them was asked: once each has their own, both are asked")
	void twoMembersOfOneSlotAreBothAsked() throws Exception {
		published(shift(null, "20:00", crew(ana)));
		holds(slots.findById(slotOf(ana)).orElseThrow(), bruno, start, end);
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		boolean anaWasAsked = !questionsTo(ana).isEmpty();
		assertThat(questionsTo(bruno)).hasSize(anaWasAsked ? 0 : 1);

		// The slot goes to the first one sent: here, the member nobody asked
		published(anaWasAsked ? shift(shiftId(), "20:00", crew(bruno), crew(ana))
				: shift(shiftId(), "20:00", crew(ana), crew(bruno)));

		jobsAt(hoursBefore(20)).dispatchDuePrompts();
		assertThat(questionsTo(ana)).contains(slotOf(ana));
		assertThat(questionsTo(bruno)).contains(slotOf(bruno));
	}

	// ---- More than 24 h before the shift ----

	@Test
	@DisplayName("TC-SCRUM-222-07 a swap and a publication days before the shift: the question goes out once, 24 h before it, to the member who has it then")
	void theQuestionGoesOutOnceAtItsTime() throws Exception {
		published(shift(null, "20:00", crew(ana)));
		UUID slot = slotOf(ana);
		says(ana, slot, COMING); // Nobody asked them yet: they said it on the week
		Slot given = held(bruno, start.plus(Duration.ofDays(7)), end.plus(Duration.ofDays(7)));
		accepted(swapAsked(ana, slots.findById(slot).orElseThrow(), bruno, given), bruno);
		await().atMost(Duration.ofSeconds(15)).until(() -> bruno.equals(holderOf(slot)));
		published(shift(shiftId(), "21:00", crew(bruno)));

		jobsAt(hoursBefore(24).minusSeconds(1)).dispatchDuePrompts();
		assertThat(questionsTo(bruno)).isEmpty();
		jobsAt(hoursBefore(24)).dispatchDuePrompts();
		jobsAt(hoursBefore(23)).dispatchDuePrompts();
		assertThat(questionsTo(bruno)).containsExactly(slot);
		assertThat(questionsTo(ana)).isEmpty();
	}

	/** Ana said that she comes and Bruno did not answer, and each changed slot: nobody is asked again. */
	private void eachKeepsTheirOwnAnswer() throws Exception {
		assertThat(seenBySupervisor(ana)).isEqualTo(COMING);
		assertThat(seenBySupervisor(bruno)).isEqualTo(NOT_ANSWERED);
		jobsAt(hoursBefore(20)).dispatchDuePrompts();
		assertThat(questionsTo(ana)).hasSize(1);
		assertThat(questionsTo(bruno)).hasSize(1);
		UUID ofBruno = slotOf(bruno);
		assertThat(jobsAt(hoursBefore(4)).expireUnanswered()).containsExactly(ofBruno);
		assertThat(holderOf(slotOf(ana))).isEqualTo(ana);
	}

	// ---- The jobs, the questions and the answers ----

	/** The question and the deadline to answer it, as the scheduler runs them, at this instant. */
	private ShiftConfirmationService jobsAt(Instant now) {
		return new ShiftConfirmationService(slots, assignments, notifications, Clock.fixed(now, ZoneOffset.UTC), 24, covers,
				4);
	}

	private Instant hoursBefore(int hours) {
		return start.minus(Duration.ofHours(hours));
	}

	/** The slots this member was asked about, one for each time. */
	private List<UUID> questionsTo(UUID memberId) {
		return jdbc.queryForList("SELECT slot_id FROM notification WHERE member_id = ? "
				+ "AND type = 'SHIFT_CONFIRMATION_REQUESTED'", UUID.class, memberId);
	}

	private void says(UUID memberId, UUID slotId, String decision) throws Exception {
		mockMvc.perform(post("/api/v1/slots/" + slotId + "/presence").header(HttpHeaders.AUTHORIZATION, token(memberId))
						.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"%s\"}".formatted(decision)))
				.andExpect(status().isAccepted());
	}

	/** The answer next to this member's name, on Wednesday, in the week as the supervisor reads it. */
	private String seenBySupervisor(UUID memberId) throws Exception {
		for (JsonNode slot : wednesdayShown().path("slots")) {
			if (memberId.toString().equals(slot.path("memberId").asString(""))) {
				return slot.path("presenceStatus").asString();
			}
		}
		throw new AssertionError("not on the shift");
	}

	private JsonNode wednesdayShown() throws Exception {
		String body = mockMvc.perform(get("/api/v1/piquetes").param("week", week())
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		for (JsonNode shift : objectMapper.readTree(body)) {
			if (wednesday.toString().equals(shift.path("dutyDate").asString())) {
				return shift;
			}
		}
		throw new AssertionError("no shift on " + wednesday);
	}

	private UUID shiftId() throws Exception {
		return UUID.fromString(wednesdayShown().path("id").asString());
	}

	private UUID slotOf(UUID memberId) {
		return jdbc.queryForObject("SELECT slot_id FROM assignment WHERE member_id = ? AND status = 'CONFIRMED'", UUID.class,
				memberId);
	}

	private UUID holderOf(UUID slotId) {
		return jdbc.queryForObject("SELECT member_id FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'", UUID.class,
				slotId);
	}

	// ---- Swaps ----

	private Slot held(UUID memberId, Instant from, Instant to) {
		Slot slot = shift(SlotRole.CREW_MEMBER, from, to);
		holds(slot, memberId, from, to);
		return slot;
	}

	private UUID swapAsked(UUID asker, Slot theirs, UUID colleague, Slot wanted) throws Exception {
		assertThat(holderOf(wanted.getId())).isEqualTo(colleague);
		String created = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(asker))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(theirs.getId(),
								wanted.getId())))
				.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
		return UUID.fromString(objectMapper.readTree(created).path("id").asString());
	}

	/** The colleague accepts, and the worker finds each of them eligible for the shift they take. */
	private void accepted(UUID swap, UUID colleague) throws Exception {
		mockMvc.perform(post("/api/v1/swaps/" + swap + "/accept").header(HttpHeaders.AUTHORIZATION, token(colleague)))
				.andExpect(status().isAccepted());
		jdbc.queryForList("SELECT id FROM swap_check WHERE swap_request_id = ?", UUID.class, swap)
				.forEach(check -> answer(check, "ELIGIBLE"));
	}

	private void approval(boolean on) throws Exception {
		mockMvc.perform(put("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
				.contentType(MediaType.APPLICATION_JSON).content("{\"approvalRequired\":%s}".formatted(on)))
				.andExpect(status().isOk());
	}

	// ---- Publications ----

	/** The supervisor publishes the week with only this shift, on Wednesday, and everyone on it is eligible. */
	private void published(String shift) throws Exception {
		String sent = mockMvc.perform(post("/api/v1/schedule-publications")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()).contentType(MediaType.APPLICATION_JSON)
						.content("{\"week\":\"%s\",\"shifts\":[%s]}".formatted(week(), shift)))
				.andExpect(status().isAccepted()).andReturn().getResponse().getContentAsString();
		UUID publication = UUID.fromString(objectMapper.readTree(sent).path("id").asString());
		jdbc.queryForList("SELECT id FROM assignment WHERE publication_id = ?", UUID.class, publication)
				.forEach(assignment -> answer(assignment, "ELIGIBLE"));
		assertThat(await().atMost(Duration.ofSeconds(20)).until(() -> jdbc.queryForObject(
				"SELECT status FROM week_publication WHERE id = ?", String.class, publication),
				state -> !"CHECKING".equals(state))).isEqualTo("PUBLISHED");
	}

	private String shift(UUID id, String until, String... assigned) {
		long drivers = Stream.of(assigned).filter(each -> each.contains("DRIVER")).count();
		String crew = "{\"role\":\"CREW_MEMBER\",\"count\":%d}".formatted(assigned.length - drivers);
		return """
				{"key":"w","id":%s,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s","crew":[%s],"assigned":[%s]}"""
				.formatted(id == null ? "null" : "\"" + id + "\"", wednesday, start, lisbon(until),
						drivers == 0 ? crew : "{\"role\":\"DRIVER\",\"count\":%d},%s".formatted(drivers, crew),
						String.join(",", assigned));
	}

	private static String driver(UUID memberId) {
		return "{\"role\":\"DRIVER\",\"memberId\":\"%s\"}".formatted(memberId);
	}

	private static String crew(UUID memberId) {
		return "{\"role\":\"CREW_MEMBER\",\"memberId\":\"%s\"}".formatted(memberId);
	}

	private Instant lisbon(String time) {
		return wednesday.atTime(LocalTime.parse(time)).atZone(LISBON).toInstant();
	}

	private String week() {
		return "%d-W%02d".formatted(wednesday.get(IsoFields.WEEK_BASED_YEAR),
				wednesday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
	}

	private static String token(UUID memberId) {
		return MockTokens.bearer(memberId, "MEMBER");
	}
}
