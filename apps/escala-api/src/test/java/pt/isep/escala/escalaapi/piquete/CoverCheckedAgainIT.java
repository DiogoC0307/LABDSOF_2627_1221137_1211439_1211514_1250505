package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.IsoFields;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/**
 * SCRUM-204: a member who gets a shift (a cover, a swap or a published week) is checked again for the other covers they
 * were asked for, or that wait for the supervisor, near that shift. Until the answer is back they can't be accepted nor
 * approved, and an answer to the check from before does not count. SCRUM-238: the same when a limit changed. The worker is replaced by its answers, so each test
 * also reads what the worker is asked. Synthetic data only.
 */
class CoverCheckedAgainIT extends CoverITSupport {

	/** Three years ahead, each test in weeks of its own: away from the weeks the other tests publish. */
	private static final AtomicInteger NEXT_WEEKS = new AtomicInteger(160);

	private static final String CHECK_PENDING = "Check pending";
	private static final String REST = "Not enough rest between this shift and another one.";
	private static final String WEEKLY_HOURS = "Over the weekly hours limit with this shift.";

	private LocalDate saturday;
	private UUID driver;

	/** A cover asked for one driver slot, whose driver can't come. */
	private record Cover(Slot slot, UUID id, Instant start, Instant end) {
	}

	@BeforeEach
	void aDriverWithNoShifts() throws Exception {
		saturday = SATURDAY.plusWeeks(NEXT_WEEKS.getAndAdd(3));
		driver = member("Again Driver", "DRIVER");
	}

	@AfterEach
	void settingsAsBefore() throws Exception {
		approval(false);
		limits(40, 11);
	}

	@Test
	@DisplayName("TC-SCRUM-204-01 two covers 4 h apart: once the driver accepts one, the other waits for a new check with that shift, and is refused with RN07; an answer to the check from before does not count")
	void twoCoversWithoutTheRest() throws Exception {
		Cover day = offered(at(saturday, 8), at(saturday, 16));
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		UUID before = offer(night);

		assertThat(accept(day).getStatus()).isEqualTo(200);
		refused(accept(night), CHECK_PENDING);
		assertThat(offer(night)).isNotEqualTo(before);
		assertThat(otherShifts(night)).containsExactly(day.start());

		answer(before, "ELIGIBLE");
		answered(night, "INELIGIBLE", "RN07");
		refused(accept(night), REST);
		assertThat(shiftsOf(driver)).containsExactly(day.start());
		assertThat(coverOf(night.slot())).containsEntry("status", "OPEN");
	}

	@Test
	@DisplayName("TC-SCRUM-204-02 two covers days apart in the same week: the other is refused with RN12; one of another month is not checked again")
	void twoCoversOverTheWeeklyHours() throws Exception {
		LocalDate monday = saturday.minusDays(5);
		Cover first = offered(at(monday, 8), at(monday, 20));
		Cover sameWeek = offered(at(saturday, 8), at(saturday, 20));
		Cover twoWeeksLater = offered(at(saturday.plusWeeks(2), 8), at(saturday.plusWeeks(2), 20));

		assertThat(accept(first).getStatus()).isEqualTo(200);
		refused(accept(sameWeek), CHECK_PENDING);
		assertThat(otherShifts(sameWeek)).containsExactly(first.start());
		answered(sameWeek, "INELIGIBLE", "RN12");
		refused(accept(sameWeek), WEEKLY_HOURS);

		// Nothing changed for this one: it is accepted at once, with no new check
		assertThat(accept(twoWeeksLater).getStatus()).isEqualTo(200);
		assertThat(shiftsOf(driver)).containsExactly(first.start(), twoWeeksLater.start());
	}

	@Test
	@DisplayName("TC-SCRUM-204-03 two covers that together break no rule are both accepted, and the driver is not asked for the second one twice")
	void twoCoversThatFit() throws Exception {
		Cover first = offered(at(saturday, 8), at(saturday, 16));
		Cover second = offered(at(saturday.plusDays(2), 8), at(saturday.plusDays(2), 16));

		assertThat(accept(first).getStatus()).isEqualTo(200);
		answered(second, "ELIGIBLE");

		assertThat(accept(second).getStatus()).isEqualTo(200);
		assertThat(shiftsOf(driver)).containsExactly(first.start(), second.start());
		assertThat(types(notified(driver, "MEMBER", second.id()))).containsExactly("COVER_REQUESTED");
	}

	@Test
	@DisplayName("TC-SCRUM-204-04 approval on: a cover waiting for the supervisor is checked again when its driver gets another shift, and can't be approved with RN07; the supervisor can still reject it")
	void aWaitingCoverIsNotApproved() throws Exception {
		Cover day = offered(at(saturday, 8), at(saturday, 16));
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		approval(true);
		assertThat(accept(day).getStatus()).isEqualTo(202);
		assertThat(accept(night).getStatus()).isEqualTo(202);

		assertThat(decide(day, "approve").getStatus()).isEqualTo(200);
		refused(decide(night, "approve"), CHECK_PENDING);
		assertThat(otherShifts(night)).containsExactly(day.start());
		// Their acceptance still waits: a second tap says so
		assertThat(accept(night).getStatus()).isEqualTo(202);

		answered(night, "INELIGIBLE", "RN07");
		refused(decide(night, "approve"), REST);
		assertThat(coverOf(night.slot())).containsEntry("status", "AWAITING").containsEntry("awaiting_member_id", driver);
		assertThat(shiftsOf(driver)).containsExactly(day.start());

		assertThat(decide(night, "reject").getStatus()).isEqualTo(200);
		assertThat(coverOf(night.slot())).containsEntry("status", "OPEN");
		assertThat(offerStatus(offer(night))).isEqualTo("NOT_OFFERED");
	}

	@Test
	@DisplayName("TC-SCRUM-204-04 approval on: when the new check accepts the driver with both shifts, the supervisor can approve")
	void aWaitingCoverThatFitsIsApproved() throws Exception {
		Cover first = offered(at(saturday, 8), at(saturday, 16));
		Cover second = offered(at(saturday.plusDays(2), 8), at(saturday.plusDays(2), 16));
		approval(true);
		accept(first);
		accept(second);
		assertThat(decide(first, "approve").getStatus()).isEqualTo(200);

		answered(second, "ELIGIBLE");

		assertThat(decide(second, "approve").getStatus()).isEqualTo(200);
		assertThat(shiftsOf(driver)).containsExactly(first.start(), second.start());
	}

	@Test
	@DisplayName("TC-SCRUM-204-04 approval on: a shift stored after the driver accepted, which nothing announced: approving finds it, asks for the check, and approves once the rules accept")
	void approvingComparesTheShifts() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		approval(true);
		assertThat(accept(night).getStatus()).isEqualTo(202);
		Instant start = at(saturday.minusDays(2), 8);
		givenUnannounced(start, at(saturday.minusDays(2), 16));

		refused(decide(night, "approve"), CHECK_PENDING);
		assertThat(otherShifts(night)).containsExactly(start);
		answered(night, "ELIGIBLE");

		assertThat(decide(night, "approve").getStatus()).isEqualTo(200);
		assertThat(shiftsOf(driver)).containsExactly(start, night.start());
	}

	@Test
	@DisplayName("TC-SCRUM-204-04 approval on: the driver gets a shift while a colleague's acceptance of the same cover waits; once it is rejected, the driver is asked again and can accept")
	void checkedAgainWhileAColleagueWaits() throws Exception {
		Cover early = offered(at(saturday.minusDays(2), 8), at(saturday.minusDays(2), 16));
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		UUID colleague = offersOf(night.id()).keySet().stream().filter(member -> !member.equals(driver)).findFirst().orElseThrow();
		UUID theirs = offersOf(night.id()).get(colleague);
		answer(theirs, "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10)).until(() -> "OFFERED".equals(offerStatus(theirs)));
		assertThat(accept(early).getStatus()).isEqualTo(200);
		approval(true);
		answered(night, "ELIGIBLE");
		assertThat(send(night, "accept", MockTokens.bearer(colleague, "MEMBER"), null).getStatus()).isEqualTo(202);

		// Checked again while the colleague waits: not told of it yet
		Instant start = at(saturday.plusDays(2), 8);
		givenUnannounced(start, at(saturday.plusDays(2), 16));
		jdbc.update("UPDATE assignment SET changed_at = now() WHERE member_id = ? AND starts_at = ?", driver, Timestamp.from(start));
		await().atMost(Duration.ofSeconds(10)).until(() -> otherShifts(night).equals(List.of(early.start(), start)));
		answered(night, "ELIGIBLE");
		assertThat(offerStatus(offer(night))).isEqualTo("OFFERED");
		assertThat(types(notified(driver, "MEMBER", night.id()))).containsExactly("COVER_REQUESTED");

		assertThat(decide(night, "reject").getStatus()).isEqualTo(200);
		assertThat(types(notified(driver, "MEMBER", night.id()))).containsExactly("COVER_REQUESTED", "COVER_REQUESTED");
		assertThat(coverOf(night.slot()).get("escalation")).isNull();
		approval(false);
		assertThat(accept(night).getStatus()).isEqualTo(200);
	}

	@Test
	@DisplayName("TC-SCRUM-204-05 a shift from a week published meanwhile: the cover of the next morning is checked with it and refused")
	void aPublishedShiftNearACover() throws Exception {
		LocalDate sunday = saturday.plusDays(1);
		Cover monday = offered(at(sunday.plusDays(1), 8), at(sunday.plusDays(1), 16));

		publishedOn(sunday, at(sunday, 20), at(sunday.plusDays(1), 4));

		refused(accept(monday), CHECK_PENDING);
		assertThat(otherShifts(monday)).containsExactly(at(sunday, 20));
		answered(monday, "INELIGIBLE", "RN07");
		refused(accept(monday), REST);
		assertThat(shiftsOf(driver)).containsExactly(at(sunday, 20));
	}

	@Test
	@DisplayName("TC-SCRUM-204-05 a shift from a swap: the cover near it is checked with it, not with the shift they gave, without anyone tapping Accept")
	void aSwappedShiftNearACover() throws Exception {
		Instant given = at(saturday.minusDays(3), 8);
		Instant taken = at(saturday, 8);
		holds(shift(SlotRole.DRIVER, given, given.plus(Duration.ofHours(8))), driver, given, given.plus(Duration.ofHours(8)));
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		UUID before = offer(night);
		assertThat(otherShifts(night)).containsExactly(given);

		swapped(given, taken);

		await().atMost(Duration.ofSeconds(10)).until(() -> !offer(night).equals(before));
		assertThat(otherShifts(night)).containsExactly(taken);
		refused(accept(night), CHECK_PENDING);
		answered(night, "INELIGIBLE", "RN07");
		refused(accept(night), REST);
		assertThat(shiftsOf(driver)).containsExactly(taken);
	}

	@Test
	@DisplayName("TC-SCRUM-204-05 a shift stored while the cover was being checked, which nothing announced: accepting finds it")
	void acceptingComparesTheShifts() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		Instant start = at(saturday, 8);
		givenUnannounced(start, at(saturday, 16));

		refused(accept(night), CHECK_PENDING);
		assertThat(otherShifts(night)).containsExactly(start);
		assertThat(shiftsOf(driver)).containsExactly(start);
	}

	@Test
	@DisplayName("TC-SCRUM-204-06 nobody else can cover and the new check refuses the driver: the supervisor is alerted")
	void nobodyIsLeft() throws Exception {
		Cover day = offered(at(saturday, 8), at(saturday, 16));
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		nobodyElse(night);

		assertThat(accept(day).getStatus()).isEqualTo(200);
		// Being checked again, the driver may still cover it
		assertThat(coverOf(night.slot()).get("escalation")).isNull();
		answered(night, "INELIGIBLE", "RN07");

		await().atMost(Duration.ofSeconds(10))
				.until(() -> "NO_CANDIDATES".equals(coverOf(night.slot()).get("escalation")));
		assertThat(types(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", night.id())))
				.containsExactlyInAnyOrder("SLOT_OPENED", "COVER_ESCALATED");
	}

	@Test
	@DisplayName("TC-SCRUM-204-07 the same driver accepts two covers 4 h apart in the same instant: only one is accepted, and the other waits for the new check")
	void twoAcceptsAtOnce() throws Exception {
		for (int round = 0; round < 5; round++) {
			LocalDate day = saturday.plusDays(round * 4L);
			Cover early = offered(at(day, 8), at(day, 16));
			Cover late = offered(at(day, 20), at(day.plusDays(1), 4));

			List<MockHttpServletResponse> answers = atOnce(early, late);

			assertThat(answers).extracting(MockHttpServletResponse::getStatus).containsExactlyInAnyOrder(200, 409);
			refused(answers.stream().filter(each -> each.getStatus() == 409).findFirst().orElseThrow(), CHECK_PENDING);
			assertThat(shiftsOf(driver)).hasSize(1);
			// The next round starts with no shifts again
			jdbc.update("UPDATE assignment SET status = 'CANCELLED' WHERE member_id = ?", driver);
			jdbc.update("UPDATE cover_request SET status = 'CLOSED' WHERE id IN (?, ?) AND status = 'OPEN'", early.id(), late.id());
		}
	}

	@Test
	@DisplayName("TC-SCRUM-204-07 the same driver accepts two covers at the same time in the same instant, with nobody else for either: only one is accepted, and the supervisor is alerted of the other")
	void twoAcceptsAtOnceOfTheSameTime() throws Exception {
		for (int round = 0; round < 3; round++) {
			LocalDate day = saturday.plusDays(round * 4L);
			Cover one = offered(at(day, 8), at(day, 16));
			Cover other = offered(at(day, 8), at(day, 16));
			nobodyElse(one);
			nobodyElse(other);

			List<MockHttpServletResponse> answers = atOnce(one, other);

			assertThat(answers).extracting(MockHttpServletResponse::getStatus).containsExactlyInAnyOrder(200, 409);
			Cover left = answers.get(0).getStatus() == 409 ? one : other;
			assertThat(objectMapper.readTree(accept(left).getContentAsString()).path("reason").asString("")).isEqualTo("ON_DUTY");
			assertThat(coverOf(left.slot())).containsEntry("status", "OPEN").containsEntry("escalation", "NO_CANDIDATES");
			jdbc.update("UPDATE assignment SET status = 'CANCELLED' WHERE member_id = ?", driver);
			jdbc.update("UPDATE cover_request SET status = 'CLOSED' WHERE id = ?", left.id());
		}
	}

	@Test
	@DisplayName("TC-SCRUM-238-01 the admin lowers the weekly hours after the driver was asked: accepting waits for a new check with the new limit, and is refused with RN12, which the driver reads")
	void acceptingAfterALowerLimit() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));

		limits(6, 11);

		refused(accept(night), CHECK_PENDING);
		assertThat(weeklyHoursAsked(night)).isEqualTo(6);
		answered(night, "INELIGIBLE", "RN12");
		refused(accept(night), WEEKLY_HOURS);
		assertThat(shiftsOf(driver)).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-238-02 approval on: the admin raises the minimum rest while the driver's acceptance waits: approving waits for a new check, and is refused with RN07")
	void approvingAfterALongerRest() throws Exception {
		holds(shift(SlotRole.DRIVER, at(saturday, 0), at(saturday, 8)), driver, at(saturday, 0), at(saturday, 8));
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		approval(true);
		assertThat(accept(night).getStatus()).isEqualTo(202);

		limits(40, 13);

		refused(decide(night, "approve"), CHECK_PENDING);
		answered(night, "INELIGIBLE", "RN07");
		refused(decide(night, "approve"), REST);
		assertThat(coverOf(night.slot())).containsEntry("status", "AWAITING").containsEntry("awaiting_member_id", driver);
		assertThat(shiftsOf(driver)).containsExactly(at(saturday, 0));
	}

	@Test
	@DisplayName("TC-SCRUM-238-03 the new limit still lets the driver cover: they are checked again, not asked twice, and the cover is theirs")
	void aLowerLimitThatStillFits() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));

		limits(8, 11);

		refused(accept(night), CHECK_PENDING);
		answered(night, "ELIGIBLE");
		assertThat(accept(night).getStatus()).isEqualTo(200);
		assertThat(shiftsOf(driver)).containsExactly(night.start());
		assertThat(types(notified(driver, "MEMBER", night.id()))).containsExactly("COVER_REQUESTED");
	}

	@Test
	@DisplayName("TC-SCRUM-238-04 the admin saves the same limits again: the driver accepts at once, with no new check")
	void theSameLimitsAgain() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		UUID before = offer(night);

		limits(40, 11);

		assertThat(accept(night).getStatus()).isEqualTo(200);
		assertThat(offer(night)).isEqualTo(before);
		assertThat(checksAsked(night)).isEqualTo(1);
		assertThat(types(notified(driver, "MEMBER", night.id()))).containsExactly("COVER_REQUESTED");
	}

	@Test
	@DisplayName("TC-SCRUM-238-05 an offer stored by the version before, which knew only the shifts: the driver is checked once more, not asked twice, and accepts")
	void anOfferFromTheVersionBefore() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		storedByTheVersionBefore(night);

		refused(accept(night), CHECK_PENDING);
		answered(night, "ELIGIBLE");
		assertThat(accept(night).getStatus()).isEqualTo(200);
		assertThat(types(notified(driver, "MEMBER", night.id()))).containsExactly("COVER_REQUESTED");
	}

	@Test
	@DisplayName("TC-SCRUM-238-05 approval on: an acceptance stored by the version before is checked once more, and approved")
	void anAcceptanceFromTheVersionBefore() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		approval(true);
		assertThat(accept(night).getStatus()).isEqualTo(202);
		storedByTheVersionBefore(night);

		refused(decide(night, "approve"), CHECK_PENDING);
		answered(night, "ELIGIBLE");
		assertThat(decide(night, "approve").getStatus()).isEqualTo(200);
		assertThat(shiftsOf(driver)).containsExactly(night.start());
	}

	@Test
	@DisplayName("TC-SCRUM-238-06 approval on: the admin lowers the limit and puts it back: the check with the lower one does not count, and the supervisor can approve")
	void aLimitPutBack() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		approval(true);
		assertThat(accept(night).getStatus()).isEqualTo(202);
		limits(6, 11);
		refused(decide(night, "approve"), CHECK_PENDING);
		UUID withTheLowerLimit = offer(night);

		limits(40, 11);

		refused(decide(night, "approve"), CHECK_PENDING);
		answer(withTheLowerLimit, "INELIGIBLE", "RN12");
		answered(night, "ELIGIBLE");
		assertThat(decide(night, "approve").getStatus()).isEqualTo(200);
		assertThat(shiftsOf(driver)).containsExactly(night.start());
	}

	@Test
	@DisplayName("TC-SCRUM-238-07 the check of a cover and the check for a direct assignment of the same driver, made from the same facts, have different ids: an answer is never taken for the other")
	void notTheCheckOfADirectAssignment() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		jdbc.update("UPDATE cover_request SET escalation = 'NO_ACCEPTANCE', escalated_at = now() WHERE id = ?", night.id());

		assertThat(send(night, "direct-checks", MockTokens.supervisor(), null).getStatus()).isEqualTo(202);

		assertThat(jdbc.queryForObject("SELECT id FROM direct_check WHERE cover_request_id = ? AND member_id = ?", UUID.class,
				night.id(), driver)).isNotEqualTo(offer(night));
	}

	@Test
	@DisplayName("TC-SCRUM-238-08 a publication filled the slot and the request goes on for an alike one of the shift: the driver accepts at once, with no new check")
	void theRequestGoesOnForAnAlikeSlot() throws Exception {
		Cover night = offered(at(saturday, 20), at(saturday.plusDays(1), 4));
		UUID before = offer(night);
		UUID alike = UUID.randomUUID();
		jdbc.update("INSERT INTO slot (id, assignment_id, role, status, piquete_id, shift_starts_at) "
				+ "SELECT ?, gen_random_uuid(), role, status, piquete_id, shift_starts_at FROM slot WHERE id = ?", alike,
				night.slot().getId());
		jdbc.update("UPDATE slot SET status = 'FILLED' WHERE id = ?", night.slot().getId());
		jdbc.update("UPDATE cover_request SET slot_id = ? WHERE id = ?", alike, night.id());

		assertThat(accept(night).getStatus()).isEqualTo(200);
		assertThat(offer(night)).isEqualTo(before);
		assertThat(jdbc.queryForObject("SELECT member_id FROM assignment WHERE slot_id = ?", UUID.class, alike))
				.isEqualTo(driver);
	}

	// ---- What the tests share ----

	private static Instant at(LocalDate day, int hour) {
		return day.atTime(hour, 0).atZone(LISBON).toInstant();
	}

	/** A slot whose driver can't come, that the worker accepts the driver of the test for. */
	private Cover offered(Instant start, Instant end) throws Exception {
		Slot slot = shift(SlotRole.DRIVER, start, end);
		holds(slot, member("Again Vacated Driver", "DRIVER"), start, end);
		cannotCome(slot);
		Cover cover = new Cover(slot, (UUID) coverOf(slot).get("id"), start, end);
		answered(cover, "ELIGIBLE");
		assertThat(offerStatus(offer(cover))).isEqualTo("OFFERED");
		return cover;
	}

	/** The worker refuses the others for the cover, so only the driver of the test is asked. */
	private void nobodyElse(Cover cover) {
		offersOf(cover.id()).forEach((member, offer) -> {
			if (!member.equals(driver)) {
				answer(offer, "INELIGIBLE", "RN06");
			}
		});
		await().atMost(Duration.ofSeconds(20)).until(() -> jdbc.queryForObject(
				"SELECT count(*) FROM cover_offer WHERE cover_request_id = ? AND status <> 'NOT_OFFERED'", Integer.class,
				cover.id()) == 1);
	}

	/** A shift of the driver dated before the checks, as from a transaction that ended after them: nothing announces it. */
	private void givenUnannounced(Instant start, Instant end) throws Exception {
		UUID id = holds(shift(SlotRole.DRIVER, start, end), member("Again Other Driver", "DRIVER"), start, end);
		jdbc.update("UPDATE assignment SET changed_at = changed_at - interval '1 day', member_id = ? WHERE id = ?", driver, id);
	}

	private UUID offer(Cover cover) {
		return offersOf(cover.id()).get(driver);
	}

	/** The worker's answer to the check there is now, stored. */
	private void answered(Cover cover, String result, String... rules) {
		UUID offer = offer(cover);
		answer(offer, result, rules);
		await().atMost(Duration.ofSeconds(10)).until(() -> !"PENDING".equals(
				jdbc.queryForObject("SELECT evaluation_state FROM cover_offer WHERE id = ?", String.class, offer)));
	}

	/** When the driver's other shifts start, as the worker is asked now. */
	private List<Instant> otherShifts(Cover cover) {
		List<Instant> starts = new ArrayList<>();
		objectMapper.readTree(pedidoOf(offer(cover))).path("candidate").path("otherAssignments")
				.forEach(each -> starts.add(Instant.parse(each.path("start").asString())));
		return starts;
	}

	/** The weekly hours of a professional that the worker is asked to use now. */
	private int weeklyHoursAsked(Cover cover) {
		return objectMapper.readTree(pedidoOf(offer(cover))).path("hourLimits").path("weeklyHours").path("professional").asInt();
	}

	/** How many times the worker was asked about the driver for this cover. */
	private int checksAsked(Cover cover) {
		return jdbc.queryForObject("SELECT count(*) FROM outbox_event WHERE routing_key = 'avaliacao.pedida' AND payload LIKE ? "
				+ "AND payload LIKE ?", Integer.class, "%\"slotId\":\"" + cover.slot().getId() + "\"%",
				"%\"memberId\":\"" + driver + "\"%");
	}

	/** The id an offer had before SCRUM-238, for a driver with no other shift. */
	private void storedByTheVersionBefore(Cover cover) {
		UUID before = UUID.nameUUIDFromBytes((cover.id() + " " + driver + " ").getBytes(StandardCharsets.UTF_8));
		jdbc.update("UPDATE cover_offer SET id = ? WHERE id = ?", before, offer(cover));
	}

	private List<Instant> shiftsOf(UUID memberId) {
		return jdbc.query("SELECT starts_at FROM assignment WHERE member_id = ? AND status = 'CONFIRMED' ORDER BY starts_at",
				(row, n) -> row.getTimestamp(1).toInstant(), memberId);
	}

	private MockHttpServletResponse accept(Cover cover) throws Exception {
		return send(cover, "accept", MockTokens.bearer(driver, "MEMBER"), null);
	}

	private MockHttpServletResponse decide(Cover cover, String decision) throws Exception {
		return send(cover, decision, MockTokens.supervisor(),
				"reject".equals(decision) ? "{\"reason\":\"Too little rest.\"}" : null);
	}

	// POST /api/v1/cover-requests/{id}/<action>; the answer is checked against the spec
	private MockHttpServletResponse send(Cover cover, String action, String token, String body) throws Exception {
		var request = post("/api/v1/cover-requests/" + cover.id() + "/" + action).header(HttpHeaders.AUTHORIZATION, token);
		if (body != null) {
			request = request.contentType(MediaType.APPLICATION_JSON).content(body);
		}
		MockHttpServletResponse response = mockMvc.perform(request).andReturn().getResponse();
		assertThat(Contracts.responseErrors("POST", "/api/v1/cover-requests/{id}/" + action, response.getStatus(),
				"application/json", response.getContentAsString())).isEmpty();
		return response;
	}

	private void refused(MockHttpServletResponse response, String why) throws Exception {
		assertThat(response.getStatus()).isEqualTo(409);
		assertThat(objectMapper.readTree(response.getContentAsString()).path("message").asString("")).isEqualTo(why);
	}

	private List<MockHttpServletResponse> atOnce(Cover... covers) throws Exception {
		CountDownLatch go = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(covers.length);
		try {
			List<Future<MockHttpServletResponse>> taps = new ArrayList<>();
			for (Cover cover : covers) {
				taps.add(pool.submit(() -> {
					go.await();
					return accept(cover);
				}));
			}
			go.countDown();
			List<MockHttpServletResponse> answers = new ArrayList<>();
			for (Future<MockHttpServletResponse> tap : taps) {
				answers.add(tap.get(20, TimeUnit.SECONDS));
			}
			return answers;
		} finally {
			pool.shutdownNow();
		}
	}

	private void approval(boolean on) throws Exception {
		mockMvc.perform(put("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content("{\"approvalRequired\":%s}".formatted(on)))
				.andExpect(status().isOk());
	}

	/** The admin saves the corps' limits: the weekly hours of a professional and the rest after a short shift, the others as they start. */
	private void limits(int weeklyHours, int restAfterShortShift) throws Exception {
		mockMvc.perform(put("/api/v1/hour-limits").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content("""
								{"weeklyHours":{"professional":%d,"volunteer":24},"extraHours":{"professional":10,"volunteer":8},
								 "minimumRest":{"afterVolunteerShift":11,"afterShortShift":%d,"afterDayShift":24,"afterNightShift":48,
								 "afterFullDayShift":72},"volunteerShift":{"shorterThan":12}}
								""".formatted(weeklyHours, restAfterShortShift)))
				.andExpect(status().isOk());
	}

	/** The supervisor publishes the week of that day, with only this shift, driven by the driver of the test. */
	private void publishedOn(LocalDate day, Instant start, Instant end) throws Exception {
		String body = """
				{"week":"%d-W%02d","seen":[],"shifts":[{"key":"new","id":null,"dutyDate":"%s","period":"NIGHT","startsAt":"%s",
				 "endsAt":"%s","crew":[{"role":"DRIVER","count":1}],"assigned":[{"role":"DRIVER","memberId":"%s"}]}]}
				""".formatted(day.get(IsoFields.WEEK_BASED_YEAR), day.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR), day,
				start.atZone(LISBON).toOffsetDateTime(), end.atZone(LISBON).toOffsetDateTime(), driver);
		JsonNode sent = objectMapper.readTree(mockMvc.perform(
						post("/api/v1/schedule-publications")
								.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor())
								.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isAccepted())
				.andReturn().getResponse().getContentAsString());
		UUID publication = UUID.fromString(sent.path("id").asString());
		answer(jdbc.queryForObject("SELECT id FROM assignment WHERE publication_id = ?", UUID.class, publication), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10)).until(() -> "PUBLISHED".equals(
				jdbc.queryForObject("SELECT status FROM week_publication WHERE id = ?", String.class, publication)));
	}

	/** The driver gives their shift to a colleague and takes the colleague's, through the API and the worker's answers. */
	private void swapped(Instant given, Instant taken) throws Exception {
		UUID colleague = member("Again Colleague", "DRIVER");
		Slot theirs = shift(SlotRole.DRIVER, taken, taken.plus(Duration.ofHours(8)));
		holds(theirs, colleague, taken, taken.plus(Duration.ofHours(8)));
		UUID mine = jdbc.queryForObject("SELECT slot_id FROM assignment WHERE member_id = ? AND starts_at = ?", UUID.class,
				driver, Timestamp.from(given));
		JsonNode asked = objectMapper.readTree(mockMvc.perform(
						post("/api/v1/swaps")
								.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(driver, "MEMBER"))
								.contentType(MediaType.APPLICATION_JSON)
								.content(objectMapper.writeValueAsString(Map.of("requesterSlotId", mine.toString(),
										"colleagueSlotId", theirs.getId().toString()))))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString());
		UUID swap = UUID.fromString(asked.path("id").asString());
		mockMvc.perform(post("/api/v1/swaps/" + swap + "/accept")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(colleague, "MEMBER")))
				.andExpect(status().isAccepted());
		jdbc.queryForList("SELECT id FROM swap_check WHERE swap_request_id = ?", UUID.class, swap)
				.forEach(check -> answer(check, "ELIGIBLE"));
		await().atMost(Duration.ofSeconds(10)).until(() -> "ACCEPTED".equals(
				jdbc.queryForObject("SELECT status FROM swap_request WHERE id = ?", String.class, swap)));
	}
}
