package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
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
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockHttpServletResponse;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/**
 * Accepting a cover request (SCRUM-73, ADR 0021): the first member to accept takes the slot at once (200), the others
 * are told it is filled, and the time from "I can't come" to the acceptance is measured. A member whose facts changed
 * after they were asked (a new unavailability, or another shift at the same time) is no longer asked: their accept
 * answers 409 no_longer_eligible with the reason. Synthetic data only.
 */
class CoverAcceptIT extends CoverITSupport {

	private static final String ACCEPT = "/api/v1/cover-requests/{id}/accept";

	@Autowired
	MeterRegistry registry;

	/** A driver slot whose driver can't come, and two other drivers the rules accepted, both asked. */
	private record Asked(Slot slot, UUID coverId, UUID vacated, UUID first, UUID second, Map<UUID, UUID> offers) {
	}

	private Asked twoDriversAsked(String prefix, Instant start, Instant end) throws Exception {
		UUID vacated = member(prefix + " Vacated Driver", "DRIVER");
		UUID first = member(prefix + " First Driver", "DRIVER");
		UUID second = member(prefix + " Second Driver", "DRIVER");
		Slot slot = shift(SlotRole.DRIVER, start, end);
		holds(slot, vacated, start, end);
		cannotCome(slot);
		UUID coverId = (UUID) coverOf(slot).get("id");
		Map<UUID, UUID> offers = offersOf(coverId);
		answer(offers.get(first), "ELIGIBLE");
		answer(offers.get(second), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10)).until(() -> "OFFERED".equals(offerStatus(offers.get(first)))
				&& "OFFERED".equals(offerStatus(offers.get(second))));
		return new Asked(slot, coverId, vacated, first, second, offers);
	}

	// POST accept as the member; the answer is checked against the spec
	private MockHttpServletResponse accept(UUID coverId, UUID memberId) throws Exception {
		MockHttpServletResponse response = mockMvc.perform(post("/api/v1/cover-requests/" + coverId + "/accept")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(memberId, "MEMBER")))
				.andReturn().getResponse();
		assertThat(Contracts.responseErrors("POST", ACCEPT, response.getStatus(), "application/json",
				response.getContentAsString())).isEmpty();
		return response;
	}

	private JsonNode json(MockHttpServletResponse response) throws Exception {
		return objectMapper.readTree(response.getContentAsString());
	}

	private String assignmentStatus(UUID slotId, UUID memberId) {
		return jdbc.queryForObject("SELECT status FROM assignment WHERE slot_id = ? AND member_id = ?", String.class,
				slotId, memberId);
	}

	private int confirmedOn(UUID slotId) {
		return jdbc.queryForObject("SELECT count(*) FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'",
				Integer.class, slotId);
	}

	// The slot as the members see the week (GET /api/v1/piquetes?week=)
	private JsonNode slotInTheWeek(Slot slot) throws Exception {
		String week = "%d-W%02d".formatted(SATURDAY.get(IsoFields.WEEK_BASED_YEAR),
				SATURDAY.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		JsonNode piquetes = objectMapper.readTree(mockMvc.perform(get("/api/v1/piquetes").param("week", week)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString());
		for (JsonNode piquete : piquetes) {
			for (JsonNode each : piquete.path("slots")) {
				if (slot.getId().toString().equals(each.path("id").asString())) {
					return each;
				}
			}
		}
		throw new AssertionError("slot not in the week");
	}

	@Test
	@DisplayName("TC-SCRUM-73-01 the first driver asked accepts: the slot is theirs, the week shows them, and the driver who can't come, the other driver asked and the supervisor are told")
	void acceptingTakesTheSlot() throws Exception {
		Asked asked = twoDriversAsked("Accept", SATURDAY_20, SUNDAY_08);

		MockHttpServletResponse response = accept(asked.coverId(), asked.first());

		assertThat(response.getStatus()).isEqualTo(200);
		JsonNode body = json(response);
		assertThat(body.path("coverRequestId").asString()).isEqualTo(asked.coverId().toString());
		assertThat(body.path("slotId").asString()).isEqualTo(asked.slot().getId().toString());
		assertThat(coverOf(asked.slot())).containsEntry("status", "FILLED")
				.containsEntry("filled_by_member_id", asked.first());
		assertThat(offerStatus(asked.offers().get(asked.first()))).isEqualTo("ACCEPTED");

		// The schedule changes: the driver holds the slot through a CONFIRMED assignment of this cover, not of a week
		Map<String, Object> held = jdbc.queryForMap(
				"SELECT id, status, cover_request_id, publication_id FROM assignment WHERE slot_id = ? AND member_id = ?",
				asked.slot().getId(), asked.first());
		assertThat(held).containsEntry("status", "CONFIRMED").containsEntry("cover_request_id", asked.coverId())
				.containsEntry("publication_id", null);
		assertThat(body.path("assignmentId").asString()).isEqualTo(held.get("id").toString());
		assertThat(assignmentStatus(asked.slot().getId(), asked.vacated())).isEqualTo("CANCELLED");
		JsonNode slot = slotInTheWeek(asked.slot());
		assertThat(slot.path("memberId").asString()).isEqualTo(asked.first().toString());
		assertThat(slot.path("status").asString()).isEqualTo("FILLED");

		// Told: the driver who can't come, the other driver asked and the supervisor; not the one who accepted
		assertThat(types(notified(asked.vacated(), "MEMBER", asked.coverId()))).containsExactly("COVER_FILLED");
		assertThat(types(notified(asked.second(), "MEMBER", asked.coverId())))
				.containsExactlyInAnyOrder("COVER_REQUESTED", "COVER_FILLED");
		assertThat(types(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", asked.coverId())))
				.containsExactlyInAnyOrder("SLOT_OPENED", "COVER_FILLED");
		assertThat(types(notified(asked.first(), "MEMBER", asked.coverId()))).containsExactly("COVER_REQUESTED");

		// Accepting again changes nothing and answers the same
		MockHttpServletResponse again = accept(asked.coverId(), asked.first());
		assertThat(again.getStatus()).isEqualTo(200);
		assertThat(json(again).path("assignmentId").asString()).isEqualTo(held.get("id").toString());
		assertThat(confirmedOn(asked.slot().getId())).isOne();
	}

	@Test
	@DisplayName("TC-SCRUM-73-02 two drivers accept in the same second: only the first stored answer takes the slot, and the other gets 409 already_filled and is told it is filled")
	void twoAcceptsAtOnceOnlyOneWins() throws Exception {
		Asked asked = twoDriversAsked("Race", SATURDAY_20.plus(Duration.ofDays(1)), SUNDAY_08.plus(Duration.ofDays(1)));

		CountDownLatch go = new CountDownLatch(1);
		ExecutorService pool = Executors.newFixedThreadPool(2);
		try {
			List<Future<MockHttpServletResponse>> answers = new ArrayList<>();
			for (UUID driver : List.of(asked.first(), asked.second())) {
				answers.add(pool.submit(() -> {
					go.await();
					return accept(asked.coverId(), driver);
				}));
			}
			go.countDown();
			List<Integer> statuses = new ArrayList<>();
			MockHttpServletResponse refused = null;
			for (Future<MockHttpServletResponse> answer : answers) {
				MockHttpServletResponse response = answer.get(20, TimeUnit.SECONDS);
				statuses.add(response.getStatus());
				if (response.getStatus() == 409) {
					refused = response;
				}
			}
			assertThat(statuses).containsExactlyInAnyOrder(200, 409);
			assertThat(json(refused).path("code").asString()).isEqualTo("already_filled");
		} finally {
			pool.shutdownNow();
		}

		assertThat(confirmedOn(asked.slot().getId())).isOne();
		UUID winner = (UUID) coverOf(asked.slot()).get("filled_by_member_id");
		UUID loser = winner.equals(asked.first()) ? asked.second() : asked.first();
		assertThat(assignmentStatus(asked.slot().getId(), winner)).isEqualTo("CONFIRMED");
		assertThat(jdbc.queryForObject("SELECT count(*) FROM assignment WHERE slot_id = ? AND member_id = ?",
				Integer.class, asked.slot().getId(), loser)).isZero();
		assertThat(types(notified(loser, "MEMBER", asked.coverId())))
				.containsExactlyInAnyOrder("COVER_REQUESTED", "COVER_FILLED");
	}

	@Test
	@DisplayName("TC-SCRUM-73-03 an accepted cover records the time from \"I can't come\" to the acceptance")
	void theTimeToCoverIsRecorded() throws Exception {
		Timer timer = registry.find("escala.cover.time_to_fill").timer();
		long before = timer == null ? 0 : timer.count();
		Asked asked = twoDriversAsked("Timed", SATURDAY_20.plus(Duration.ofDays(2)), SUNDAY_08.plus(Duration.ofDays(2)));

		assertThat(accept(asked.coverId(), asked.second()).getStatus()).isEqualTo(200);

		Map<String, Object> request = coverOf(asked.slot());
		Duration toFill = Duration.between(((Timestamp) request.get("opened_at")).toInstant(),
				((Timestamp) request.get("filled_at")).toInstant());
		assertThat(toFill).isPositive().isLessThan(Duration.ofMinutes(1));
		Timer recorded = registry.find("escala.cover.time_to_fill").timer();
		assertThat(recorded).isNotNull();
		assertThat(recorded.count()).isEqualTo(before + 1);
		assertThat(recorded.max(TimeUnit.MILLISECONDS)).isGreaterThanOrEqualTo(toFill.toMillis() - 1);
	}

	@Test
	@DisplayName("TC-SCRUM-73-04 a driver asked who then declares an unavailability on the shift is no longer asked: 409 no_longer_eligible, UNAVAILABLE; the other driver still covers")
	void anUnavailabilityWithdrawsTheOffer() throws Exception {
		Instant start = SATURDAY_20.plus(Duration.ofDays(3));
		Asked asked = twoDriversAsked("Away Later", start, SUNDAY_08.plus(Duration.ofDays(3)));

		unavailable(asked.first(), start.minus(Duration.ofHours(1)), start.plus(Duration.ofHours(2)));

		assertThat(offerStatus(asked.offers().get(asked.first()))).isEqualTo("NOT_OFFERED");
		MockHttpServletResponse refused = accept(asked.coverId(), asked.first());
		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(json(refused).path("code").asString()).isEqualTo("no_longer_eligible");
		assertThat(json(refused).path("reason").asString()).isEqualTo("UNAVAILABLE");
		assertThat(coverOf(asked.slot())).containsEntry("status", "OPEN");

		assertThat(accept(asked.coverId(), asked.second()).getStatus()).isEqualTo(200);
	}

	@Test
	@DisplayName("TC-SCRUM-73-05 a driver asked for two slots at the same time takes one: the other offer is withdrawn (409 no_longer_eligible, ON_DUTY), and a member not asked gets 404")
	void takingOneShiftWithdrawsTheOtherAtTheSameTime() throws Exception {
		Instant start = SATURDAY_20.plus(Duration.ofDays(4));
		Instant end = SUNDAY_08.plus(Duration.ofDays(4));
		Asked one = twoDriversAsked("Both One", start, end);
		// A second slot at the same time, whose driver can't come either; the first driver of the first is asked too
		UUID vacated = member("Both Two Vacated Driver", "DRIVER");
		Slot other = shift(SlotRole.DRIVER, start, end);
		holds(other, vacated, start, end);
		cannotCome(other);
		UUID otherCover = (UUID) coverOf(other).get("id");
		UUID otherOffer = offersOf(otherCover).get(one.first());
		answer(otherOffer, "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10)).until(() -> "OFFERED".equals(offerStatus(otherOffer)));

		assertThat(accept(one.coverId(), one.first()).getStatus()).isEqualTo(200);

		assertThat(offerStatus(otherOffer)).isEqualTo("NOT_OFFERED");
		MockHttpServletResponse refused = accept(otherCover, one.first());
		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(json(refused).path("code").asString()).isEqualTo("no_longer_eligible");
		assertThat(json(refused).path("reason").asString()).isEqualTo("ON_DUTY");

		// Someone never asked for this cover, and a cover that does not exist: 404
		assertThat(accept(otherCover, vacated).getStatus()).isEqualTo(404);
		assertThat(accept(UUID.randomUUID(), one.second()).getStatus()).isEqualTo(404);
		// Without a token: 401
		mockMvc.perform(post("/api/v1/cover-requests/" + otherCover + "/accept")).andExpect(status().isUnauthorized());
	}
}
