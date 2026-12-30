package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/**
 * Accepting a swap checks each member for the shift they would take, never for the one they leave (SCRUM-187, RF24).
 * The week is published, so the two members who leave already have a current ELIGIBLE evaluation. The worker's answers
 * are sent by the test; what it is asked is read from the outbox.
 */
class SwapCheckedMembersIT extends CoverITSupport {

	private static final Instant TUESDAY_08 = SATURDAY.plusDays(3).atTime(8, 0).atZone(LISBON).toInstant();

	private static final Instant TUESDAY_20 = SATURDAY.plusDays(3).atTime(20, 0).atZone(LISBON).toInstant();

	private UUID requester;

	private UUID colleague;

	private Slot saturday;

	private Slot tuesday;

	private UUID swap;

	/** The requester holds Saturday night and asks for the colleague's Tuesday. */
	@BeforeEach
	void aSwapOfTwoPublishedShifts() throws Exception {
		requester = member("Swap Check Requester", "DRIVER");
		colleague = member("Swap Check Colleague", "DRIVER");
		saturday = shift(SlotRole.DRIVER, SATURDAY_20, SUNDAY_08);
		tuesday = shift(SlotRole.DRIVER, TUESDAY_08, TUESDAY_20);
		eligible(holds(saturday, requester, SATURDAY_20, SUNDAY_08));
		eligible(holds(tuesday, colleague, TUESDAY_08, TUESDAY_20));
		String created = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(requester))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(saturday.getId(),
								tuesday.getId())))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		swap = UUID.fromString(objectMapper.readTree(created).path("id").asString());
	}

	// The other cover and swap tests share this database
	@AfterEach
	void settingsAsBefore() throws Exception {
		weeklyLimitOfVolunteers(24);
		approval(false);
	}

	@Test
	@DisplayName("TC-SCRUM-187-01 a colleague unavailable for the shift they would take is refused with the reason, and both shifts stay")
	void anUnavailableColleagueIsRefused() throws Exception {
		unavailable(colleague, SATURDAY_20, SUNDAY_08);

		accept().andExpect(status().isAccepted()).andExpect(jsonPath("$.status").value("PENDING"));
		assertThat(unavailabilitiesAskedFor(colleague)).isEqualTo(1);
		assertThat(unavailabilitiesAskedFor(requester)).isZero();
		answer(checks().get(requester), "ELIGIBLE");
		answer(checks().get(colleague), "INELIGIBLE", "RN06");

		await().atMost(Duration.ofSeconds(15)).untilAsserted(
				() -> assertThat(opened(colleague).path("refusal").asString()).isEqualTo("Unavailable then."));
		// TC-SCRUM-187-05: not why, to the member who asked
		assertThat(opened(requester).path("refusal").asString()).isEqualTo("Your colleague can't take this shift.");
		assertThat(opened(colleague).path("status").asString()).isEqualTo("PENDING");
		accept().andExpect(status().isConflict())
				.andExpect(jsonPath("$.errors[0].code").value("not_eligible"))
				.andExpect(jsonPath("$.message").value("Unavailable then."))
				.andExpect(jsonPath("$.refusalDetail.code").value("rules"))
				.andExpect(jsonPath("$.refusalDetail.rules[0]").value("RN06"));
		assertNothingChanged();
	}

	@Test
	@DisplayName("TC-SCRUM-187-02 the swap is applied only when both are eligible for the shift they take; TC-SCRUM-187-04 its checks keep the rules and their version")
	void appliedWhenBothMayTakeTheShift() throws Exception {
		accept().andExpect(status().isAccepted());
		// Accepted twice, by a double tap: still one check each
		accept().andExpect(status().isAccepted());
		Map<UUID, UUID> asked = checks();
		assertThat(asked).containsOnlyKeys(requester, colleague);
		answer(asked.get(colleague), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(15)).until(() -> "ELIGIBLE".equals(resultOf(asked.get(colleague))));
		assertNothingChanged();

		answer(asked.get(requester), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(15)).untilAsserted(
				() -> assertThat(opened(colleague).path("status").asString()).isEqualTo("ACCEPTED"));

		assertThat(holder(saturday)).isEqualTo(colleague);
		assertThat(holder(tuesday)).isEqualTo(requester);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM notification WHERE type = 'SWAP_APPLIED' "
				+ "AND swap_request_id = ? AND member_id = ?", Integer.class, swap, colleague)).isEqualTo(1);
		assertThat(jdbc.queryForList("SELECT slot_id, result, violated_rules, engine_version FROM swap_check "
				+ "WHERE swap_request_id = ? AND evaluated_at IS NOT NULL AND evaluation_event_id IS NOT NULL", swap))
				.containsExactlyInAnyOrder(
						Map.of("slot_id", saturday.getId(), "result", "ELIGIBLE", "violated_rules", "",
								"engine_version", "REGRAS_V1"),
						Map.of("slot_id", tuesday.getId(), "result", "ELIGIBLE", "violated_rules", "",
								"engine_version", "REGRAS_V1"));
	}

	@Test
	@DisplayName("TC-SCRUM-187-03 a change after the check was asked asks for another one, and the old answer is not used")
	void aCheckOlderThanTheMembersChangeIsNotUsed() throws Exception {
		accept().andExpect(status().isAccepted());
		Map<UUID, UUID> old = checks();
		unavailable(colleague, SATURDAY_20, SUNDAY_08);

		// Answered after the change, with the facts from before it
		answer(old.get(requester), "ELIGIBLE");
		answer(old.get(colleague), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(15)).until(() -> !old.get(colleague).equals(checks().get(colleague)));
		assertThat(checks()).containsEntry(requester, old.get(requester)).hasSize(2);
		assertThat(unavailabilitiesAskedFor(colleague)).isEqualTo(1);
		assertNothingChanged();
		answer(checks().get(colleague), "INELIGIBLE", "RN06");
		await().atMost(Duration.ofSeconds(15)).untilAsserted(
				() -> assertThat(opened(colleague).path("refusal").asString()).isEqualTo("Unavailable then."));

		// Free again: the refusal is older than this change, and accepting asks once more
		UUID period = jdbc.queryForObject("SELECT id FROM unavailability WHERE member_id = ?", UUID.class, colleague);
		mockMvc.perform(delete("/api/v1/unavailabilities/{id}", period).header(HttpHeaders.AUTHORIZATION, token(colleague)))
				.andExpect(status().is2xxSuccessful());
		accept().andExpect(status().isAccepted()).andExpect(jsonPath("$.refusal").isEmpty());
		answer(checks().get(colleague), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> assertThat(holder(saturday)).isEqualTo(colleague));
	}

	@Test
	@DisplayName("TC-SCRUM-177-06 a limit changed after the check was asked asks for other ones, and the old answers are not used")
	void aCheckWithTheOldHourLimitsIsNotUsed() throws Exception {
		accept().andExpect(status().isAccepted());
		Map<UUID, UUID> old = checks();
		try {
			weeklyLimitOfVolunteers(20);

			// Answered after the change, with the limits from before it
			answer(old.get(requester), "ELIGIBLE");
			answer(old.get(colleague), "ELIGIBLE");
			await().atMost(Duration.ofSeconds(15)).untilAsserted(
					() -> assertThat(checks()).hasSize(2).doesNotContainValue(old.get(requester))
							.doesNotContainValue(old.get(colleague)));
			assertNothingChanged();
			assertThat(checks().values()).allSatisfy(check -> assertThat(objectMapper.readTree(pedidoOf(check))
					.path("hourLimits").path("weeklyHours").path("volunteer").asInt()).isEqualTo(20));

			for (UUID check : checks().values()) {
				answer(check, "ELIGIBLE");
			}
			await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> assertThat(holder(saturday)).isEqualTo(colleague));
		}
		finally {
			weeklyLimitOfVolunteers(24);
		}
	}

	@Test
	@DisplayName("TC-SCRUM-187-05 the colleague is not told why the member who asked can't take their shift")
	void theColleagueDoesNotReadTheRequestersReason() throws Exception {
		unavailable(requester, TUESDAY_08, TUESDAY_20);
		accept().andExpect(status().isAccepted());
		answer(checks().get(colleague), "ELIGIBLE");
		answer(checks().get(requester), "INELIGIBLE", "RN06");

		await().atMost(Duration.ofSeconds(15)).untilAsserted(
				() -> assertThat(opened(requester).path("refusal").asString()).isEqualTo("Unavailable then."));
		assertThat(opened(colleague).path("refusal").asString()).isEqualTo("Your colleague can't take this shift.");
		accept().andExpect(status().isConflict())
				.andExpect(jsonPath("$.message").value("Your colleague can't take this shift."));
		assertNothingChanged();
	}

	@Test
	@DisplayName("TC-SCRUM-187-07 a check the worker could not make is asked again when the colleague accepts again")
	void aFailedCheckIsAskedAgain() throws Exception {
		accept().andExpect(status().isAccepted());
		Map<UUID, UUID> asked = checks();
		answer(asked.get(requester), "ELIGIBLE");
		answer(asked.get(colleague), "FAILED");
		await().atMost(Duration.ofSeconds(15)).untilAsserted(
				() -> assertThat(opened(colleague).path("checkFailed").asBoolean()).isTrue());
		assertThat(opened(requester).path("checkFailed").asBoolean()).isTrue();
		assertThat(opened(requester).path("refusal").isNull()).isTrue();
		assertThat(timesAsked(asked.get(colleague))).isEqualTo(1);

		accept().andExpect(status().isAccepted()).andExpect(jsonPath("$.checkFailed").value(false));
		assertThat(checks()).isEqualTo(asked);
		assertThat(timesAsked(asked.get(colleague))).isEqualTo(2);
		assertThat(timesAsked(asked.get(requester))).isEqualTo(1);
		answer(asked.get(colleague), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> assertThat(holder(saturday)).isEqualTo(colleague));
	}

	// ---- SCRUM-219: the member who asked is told that the rules refused the swap ----

	@Test
	@DisplayName("TC-SCRUM-219-01 when the rules refuse the colleague, the member who asked is told once that the swap can't be done, with both shifts and not why")
	void whoAskedIsToldOfTheRefusal() throws Exception {
		unavailable(colleague, SATURDAY_20, SUNDAY_08);
		accept().andExpect(status().isAccepted());
		answer(checks().get(requester), "ELIGIBLE");
		answer(checks().get(colleague), "INELIGIBLE", "RN06");
		answered(checks().get(requester), "ELIGIBLE");
		answered(checks().get(colleague), "INELIGIBLE");

		JsonNode told = onlyRefusalTold();
		assertThat(Instant.parse(told.path("startsAt").asString())).isEqualTo(SATURDAY_20);
		assertThat(Instant.parse(told.path("endsAt").asString())).isEqualTo(SUNDAY_08);
		assertThat(Instant.parse(told.path("previousStartsAt").asString())).isEqualTo(TUESDAY_08);
		assertThat(Instant.parse(told.path("previousEndsAt").asString())).isEqualTo(TUESDAY_20);
		assertThat(told.path("role").asString()).isEqualTo("DRIVER");
		assertThat(told.path("counterpartRole").asString()).isEqualTo("DRIVER");
		assertThat(told.path("read").asBoolean()).isFalse();
		// AC3: the colleague is unavailable then, which only they may read
		assertThat(told.toString()).doesNotContain("Unavailable", "RN06");
		assertNothingChanged();
	}

	@Test
	@DisplayName("TC-SCRUM-219-02 from that notification, the member who asked opens the swap and asks someone else")
	void whoAskedCanAskSomeoneElse() throws Exception {
		UUID other = member("Swap Check Other Colleague", "DRIVER");
		Slot wednesday = shift(SlotRole.DRIVER, TUESDAY_08.plus(Duration.ofDays(1)), TUESDAY_20.plus(Duration.ofDays(1)));
		holds(wednesday, other, TUESDAY_08.plus(Duration.ofDays(1)), TUESDAY_20.plus(Duration.ofDays(1)));
		accept().andExpect(status().isAccepted());
		answer(checks().get(colleague), "INELIGIBLE", "RN07");
		answered(checks().get(colleague), "INELIGIBLE");

		assertThat(onlyRefusalTold().path("swapRequestId").asString()).isEqualTo(swap.toString());
		JsonNode refused = opened(requester);
		assertThat(refused.path("refusal").asString()).isEqualTo("Your colleague can't take this shift.");
		String mine = refused.path("requesterSlotId").asString();
		mockMvc.perform(get("/api/v1/swaps/options").param("slotId", mine)
						.header(HttpHeaders.AUTHORIZATION, token(requester)))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$[?(@.slotId == '%s')]".formatted(wednesday.getId())).isNotEmpty());
		mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, token(requester))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(mine, wednesday.getId())))
				.andExpect(status().isCreated());
		assertThat(types(notificationsOf(other, "MEMBER"))).containsExactly("SWAP_REQUESTED");
	}

	@Test
	@DisplayName("TC-SCRUM-219-03 the notification says the same when it is the member who asked that the rules refuse")
	void theNotificationDoesNotSayWhoWasRefused() throws Exception {
		unavailable(requester, TUESDAY_08, TUESDAY_20);
		accept().andExpect(status().isAccepted());
		answer(checks().get(requester), "INELIGIBLE", "RN06");
		answered(checks().get(requester), "INELIGIBLE");

		assertThat(onlyRefusalTold().toString()).doesNotContain("Unavailable", "RN06");
		// They read their own reason when they open the swap, as before
		assertThat(opened(requester).path("refusal").asString()).isEqualTo("Unavailable then.");
	}

	@Test
	@DisplayName("TC-SCRUM-219-04 both refused, the same answer again and the swap accepted again: still told once")
	void whoAskedIsNotToldTwice() throws Exception {
		accept().andExpect(status().isAccepted());
		Map<UUID, UUID> asked = checks();
		answer(asked.get(colleague), "INELIGIBLE", "RN07");
		answered(asked.get(colleague), "INELIGIBLE");
		answer(asked.get(requester), "INELIGIBLE", "RN07");
		answered(asked.get(requester), "INELIGIBLE");
		onlyRefusalTold();

		accept().andExpect(status().isConflict()).andExpect(jsonPath("$.errors[0].code").value("not_eligible"));
		Instant first = evaluatedAt(asked.get(colleague));
		answer(asked.get(colleague), "INELIGIBLE", "RN07");
		await().atMost(Duration.ofSeconds(15)).until(() -> evaluatedAt(asked.get(colleague)).isAfter(first));
		onlyRefusalTold();
	}

	@Test
	@DisplayName("TC-SCRUM-219-05 a check the worker could not make tells nobody; refused once it is made, the member who asked is told")
	void aFailedCheckTellsNobody() throws Exception {
		accept().andExpect(status().isAccepted());
		Map<UUID, UUID> asked = checks();
		answer(asked.get(requester), "ELIGIBLE");
		answer(asked.get(colleague), "FAILED");
		await().atMost(Duration.ofSeconds(15)).untilAsserted(
				() -> assertThat(opened(requester).path("checkFailed").asBoolean()).isTrue());
		answered(asked.get(requester), "ELIGIBLE");
		assertThat(aboutTheSwap(requester)).isEmpty();
		assertThat(types(aboutTheSwap(colleague))).containsExactly("SWAP_REQUESTED");

		accept().andExpect(status().isAccepted());
		answer(asked.get(colleague), "INELIGIBLE", "RN07");
		answered(asked.get(colleague), "INELIGIBLE");
		onlyRefusalTold();
	}

	@Test
	@DisplayName("TC-SCRUM-219-06 a refusal with facts from before a change tells nobody, and the swap is checked again and applied")
	void aRefusalWithOldFactsTellsNobody() throws Exception {
		unavailable(colleague, SATURDAY_20, SUNDAY_08);
		accept().andExpect(status().isAccepted());
		Map<UUID, UUID> old = checks();
		UUID period = jdbc.queryForObject("SELECT id FROM unavailability WHERE member_id = ?", UUID.class, colleague);
		mockMvc.perform(delete("/api/v1/unavailabilities/{id}", period).header(HttpHeaders.AUTHORIZATION, token(colleague)))
				.andExpect(status().is2xxSuccessful());

		answer(old.get(colleague), "INELIGIBLE", "RN06");
		await().atMost(Duration.ofSeconds(15)).until(() -> !old.get(colleague).equals(checks().get(colleague)));
		assertThat(aboutTheSwap(requester)).isEmpty();

		answer(checks().get(requester), "ELIGIBLE");
		answer(checks().get(colleague), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> assertThat(holder(saturday)).isEqualTo(colleague));
		assertThat(types(aboutTheSwap(requester))).containsExactly("SWAP_APPLIED");
	}

	/** The only thing the member who asked was told about the swap: that it can't be done. The colleague was not. */
	private JsonNode onlyRefusalTold() throws Exception {
		List<JsonNode> told = aboutTheSwap(requester);
		assertThat(types(told)).containsExactly("SWAP_DECLINED");
		assertThat(told.getFirst().path("note").asString())
				.isEqualTo("This swap can't be done: one of you can't take the other's shift.");
		assertThat(types(aboutTheSwap(colleague))).containsExactly("SWAP_REQUESTED");
		return told.getFirst();
	}

	private List<JsonNode> aboutTheSwap(UUID memberId) throws Exception {
		return notificationsOf(memberId, "MEMBER").stream()
				.filter(each -> swap.toString().equals(each.path("swapRequestId").asString("")))
				.toList();
	}

	// The answer and what it tells are stored together: once the answer is seen, nothing more comes from it
	private void answered(UUID check, String result) {
		await().atMost(Duration.ofSeconds(15)).until(() -> result.equals(resultOf(check)));
	}

	private Instant evaluatedAt(UUID check) {
		return jdbc.queryForObject("SELECT evaluated_at FROM swap_check WHERE id = ?", java.sql.Timestamp.class, check)
				.toInstant();
	}

	@Test
	@DisplayName("TC-SCRUM-229-01 a limit changed while the swap waits for the supervisor: approving checks both members again, and nothing changes")
	void anApprovalWithTheOldHourLimitsChecksAgain() throws Exception {
		Map<UUID, UUID> old = waitingForTheSupervisor();
		weeklyLimitOfVolunteers(20);

		assertCheckPending(approve());

		Map<UUID, UUID> asked = checks();
		assertThat(asked).containsOnlyKeys(requester, colleague).doesNotContainValue(old.get(requester))
				.doesNotContainValue(old.get(colleague));
		assertThat(asked.values()).allSatisfy(check -> assertThat(objectMapper.readTree(pedidoOf(check))
				.path("hourLimits").path("weeklyHours").path("volunteer").asInt()).isEqualTo(20));
		assertStillWaiting();
	}

	@Test
	@DisplayName("TC-SCRUM-229-02 the new check refuses a member: approving answers who and why, and nothing changes")
	void anApprovalRefusedByTheNewCheckSaysWhy() throws Exception {
		waitingForTheSupervisor();
		weeklyLimitOfVolunteers(20);
		assertCheckPending(approve());
		Map<UUID, UUID> asked = checks();
		answer(asked.get(requester), "ELIGIBLE");
		answer(asked.get(colleague), "INELIGIBLE", "RN12");
		await().atMost(Duration.ofSeconds(15)).until(() -> "ELIGIBLE".equals(resultOf(asked.get(requester)))
				&& "INELIGIBLE".equals(resultOf(asked.get(colleague))));

		approve().andExpect(status().isConflict())
				.andExpect(jsonPath("$.errors[0].code").value("not_eligible"))
				.andExpect(jsonPath("$.message").value("This swap can't be approved. "
						+ "Swap Check Colleague: Over the weekly hours limit with this shift."))
				.andExpect(jsonPath("$.refusalDetail.code").value("members_refused"))
				.andExpect(jsonPath("$.refusalDetail.members[0].memberName").value("Swap Check Colleague"))
				.andExpect(jsonPath("$.refusalDetail.members[0].rules[0]").value("RN12"));

		assertStillWaiting();
	}

	@Test
	@DisplayName("TC-SCRUM-229-03 the new check accepts both: the swap still waits, and approving again applies it")
	void anApprovalAfterTheNewCheckIsApplied() throws Exception {
		waitingForTheSupervisor();
		weeklyLimitOfVolunteers(20);
		assertCheckPending(approve());
		Map<UUID, UUID> asked = checks();
		for (UUID check : asked.values()) {
			answer(check, "ELIGIBLE");
			await().atMost(Duration.ofSeconds(15)).until(() -> "ELIGIBLE".equals(resultOf(check)));
		}
		assertStillWaiting();

		approve().andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACCEPTED"));

		assertThat(checks()).isEqualTo(asked);
		assertExchanged();
	}

	@Test
	@DisplayName("TC-SCRUM-229-04 a limit saved with the same value, or changed before the checks: approving works as before, with no new check")
	void anApprovalWithTheSameHourLimitsAsksNothing() throws Exception {
		weeklyLimitOfVolunteers(20);
		Map<UUID, UUID> asked = waitingForTheSupervisor();
		weeklyLimitOfVolunteers(20);

		approve().andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACCEPTED"));

		assertThat(checks()).isEqualTo(asked);
		assertThat(asked.values()).allSatisfy(check -> assertThat(timesAsked(check)).isEqualTo(1));
		assertExchanged();
	}

	@Test
	@DisplayName("TC-SCRUM-229-05 the worker does not answer, or can't check: the swap keeps waiting, and is never applied without a check")
	void anApprovalIsNeverAppliedWithoutACheck() throws Exception {
		waitingForTheSupervisor();
		weeklyLimitOfVolunteers(20);
		assertCheckPending(approve());
		Map<UUID, UUID> asked = checks();

		// No answer yet: approving again asks nothing more
		assertCheckPending(approve());
		assertThat(checks()).isEqualTo(asked);
		assertThat(asked.values()).allSatisfy(check -> assertThat(timesAsked(check)).isEqualTo(1));

		// The worker gave up on one of them: approving asks for that one again
		answer(asked.get(requester), "ELIGIBLE");
		answer(asked.get(colleague), "FAILED");
		await().atMost(Duration.ofSeconds(15)).until(() -> "ELIGIBLE".equals(resultOf(asked.get(requester)))
				&& "FAILED".equals(stateOf(asked.get(colleague))));
		assertCheckPending(approve());
		assertThat(checks()).isEqualTo(asked);
		assertThat(timesAsked(asked.get(requester))).isEqualTo(1);
		assertThat(timesAsked(asked.get(colleague))).isEqualTo(2);
		assertStillWaiting();

		answer(asked.get(colleague), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(15)).until(() -> "ELIGIBLE".equals(resultOf(asked.get(colleague))));
		approve().andExpect(status().isOk());
		assertExchanged();
	}

	@Test
	@DisplayName("TC-SCRUM-229-06 a member put on another shift at that time while the swap waits is checked again before the approval")
	void anApprovalAfterAnotherShiftChecksAgain() throws Exception {
		Map<UUID, UUID> old = waitingForTheSupervisor();
		holds(shift(SlotRole.DRIVER, SATURDAY_20, SUNDAY_08), colleague, SATURDAY_20, SUNDAY_08);

		assertCheckPending(approve());

		assertThat(checks()).containsEntry(requester, old.get(requester)).doesNotContainValue(old.get(colleague));
		assertStillWaiting();
	}

	/** The corps requires approval, the colleague accepts and the rules accept both. Gives the checks, by member. */
	private Map<UUID, UUID> waitingForTheSupervisor() throws Exception {
		approval(true);
		accept().andExpect(status().isAccepted());
		Map<UUID, UUID> asked = checks();
		for (UUID check : asked.values()) {
			answer(check, "ELIGIBLE");
		}
		await().atMost(Duration.ofSeconds(15)).untilAsserted(
				() -> assertThat(opened(colleague).path("status").asString()).isEqualTo("AWAITING_APPROVAL"));
		return asked;
	}

	private ResultActions approve() throws Exception {
		ResultActions answered = mockMvc.perform(post("/api/v1/swaps/{id}/approve", swap)
				.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()));
		assertMatchesTheContract("POST", "/api/v1/swaps/{id}/approve", answered.andReturn());
		return answered;
	}

	// Only the message, as for a cover: the app then says that the shifts are being checked again, and keeps Approve
	private static void assertCheckPending(ResultActions answered) throws Exception {
		answered.andExpect(status().isConflict())
				.andExpect(jsonPath("$.message").value("Check pending"))
				.andExpect(jsonPath("$.code").doesNotExist())
				.andExpect(jsonPath("$.errors").doesNotExist());
	}

	// Nothing changed, and the supervisor was asked only once
	private void assertStillWaiting() throws Exception {
		assertThat(opened(colleague).path("status").asString()).isEqualTo("AWAITING_APPROVAL");
		assertThat(holder(saturday)).isEqualTo(requester);
		assertThat(holder(tuesday)).isEqualTo(colleague);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM notification WHERE type = 'SWAP_APPROVAL_REQUESTED' "
				+ "AND swap_request_id = ? AND member_id = ?", Integer.class, swap, MockTokens.SUPERVISOR_ID)).isEqualTo(1);
	}

	private void assertExchanged() {
		assertThat(holder(saturday)).isEqualTo(colleague);
		assertThat(holder(tuesday)).isEqualTo(requester);
	}

	private void approval(boolean on) throws Exception {
		mockMvc.perform(put("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content("{\"approvalRequired\":%s}".formatted(on)))
				.andExpect(status().isOk());
	}

	private String stateOf(UUID check) {
		return jdbc.queryForObject("SELECT evaluation_state FROM swap_check WHERE id = ?", String.class, check);
	}

	private void weeklyLimitOfVolunteers(int hours) throws Exception {
		mockMvc.perform(put("/api/v1/hour-limits").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"weeklyHours":{"professional":40,"volunteer":%d},"extraHours":{"professional":10,"volunteer":8}}
								""".formatted(hours)))
				.andExpect(status().isOk());
	}

	private int timesAsked(UUID check) {
		return jdbc.queryForObject("SELECT count(DISTINCT id) FROM outbox_event WHERE routing_key = 'avaliacao.pedida' "
				+ "AND payload LIKE ?", Integer.class, "%\"assignmentId\":\"" + check + "\"%");
	}

	private ResultActions accept() throws Exception {
		ResultActions answered = mockMvc.perform(
				post("/api/v1/swaps/{id}/accept", swap).header(HttpHeaders.AUTHORIZATION, token(colleague)));
		assertMatchesTheContract("POST", "/api/v1/swaps/{id}/accept", answered.andReturn());
		return answered;
	}

	private JsonNode opened(UUID memberId) throws Exception {
		MvcResult answered = mockMvc.perform(
				get("/api/v1/swaps/{id}", swap).header(HttpHeaders.AUTHORIZATION, token(memberId))).andReturn();
		assertMatchesTheContract("GET", "/api/v1/swaps/{id}", answered);
		return objectMapper.readTree(answered.getResponse().getContentAsString());
	}

	private static void assertMatchesTheContract(String method, String path, MvcResult answered) throws Exception {
		assertThat(Contracts.responseErrors(method, path, answered.getResponse().getStatus(), "application/json",
				answered.getResponse().getContentAsString())).isEmpty();
	}

	/** The checks of the swap, by member. */
	private Map<UUID, UUID> checks() {
		return jdbc.query("SELECT id, member_id FROM swap_check WHERE swap_request_id = ?",
				(row, n) -> Map.entry(row.getObject("member_id", UUID.class), row.getObject("id", UUID.class)), swap)
				.stream().collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
	}

	private int unavailabilitiesAskedFor(UUID memberId) {
		return objectMapper.readTree(pedidoOf(checks().get(memberId))).path("candidate").path("unavailabilities").size();
	}

	private String resultOf(UUID check) {
		return jdbc.queryForObject("SELECT result FROM swap_check WHERE id = ?", String.class, check);
	}

	private void assertNothingChanged() {
		assertThat(holder(saturday)).isEqualTo(requester);
		assertThat(holder(tuesday)).isEqualTo(colleague);
	}

	private UUID holder(Slot slot) {
		return jdbc.queryForObject("SELECT member_id FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'",
				UUID.class, slot.getId());
	}

	// As publishing the week leaves it: the member who holds the shift was found eligible for it
	private void eligible(UUID assignmentId) {
		jdbc.update("""
				UPDATE assignment
				SET evaluation_state = 'EVALUATED', result = 'ELIGIBLE', engine_version = 'REGRAS_V1',
				    evaluated_at = changed_at + interval '1 second', evaluation_event_id = ?
				WHERE id = ?
				""", UUID.randomUUID(), assignmentId);
	}

	private static String token(UUID memberId) {
		return MockTokens.bearer(memberId, "MEMBER");
	}
}
