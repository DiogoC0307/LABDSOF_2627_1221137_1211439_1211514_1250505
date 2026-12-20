package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/**
 * Supervisor approval when the corps requires it (SCRUM-74, RN11, D-01 option C). With approval on, an accepted swap or
 * cover waits for the supervisor and nothing changes; a rejection keeps its reason; a rejected cover goes back to the
 * other members asked. With approval off, a swap is applied at once and the supervisor is only informed. Synthetic data
 * only. The setting is put back to off after each test, as the cover tests share this database.
 */
class SupervisorApprovalIT extends CoverITSupport {

	/** Two weeks ahead, away from the other cover tests' Saturday. */
	private static final Instant SWAP_A_START = SATURDAY.plusDays(14).atTime(8, 0).atZone(LISBON).toInstant();

	private static final Instant SWAP_A_END = SATURDAY.plusDays(14).atTime(20, 0).atZone(LISBON).toInstant();

	private static final Instant SWAP_B_START = SATURDAY.plusDays(16).atTime(8, 0).atZone(LISBON).toInstant();

	private static final Instant SWAP_B_END = SATURDAY.plusDays(16).atTime(20, 0).atZone(LISBON).toInstant();

	@AfterEach
	void approvalOff() throws Exception {
		approval(false);
	}

	@Test
	@DisplayName("TC-SCRUM-74-01 approval on: a valid swap the colleague accepts waits for the supervisor and nothing changes yet")
	void swapWaitsForTheSupervisor() throws Exception {
		approval(true);
		Swap swap = aSwap("Wait");

		MockHttpServletResponse accepted = swapAction(swap.id(), "accept", MockTokens.bearer(swap.colleague(), "MEMBER"), null);

		assertThat(accepted.getStatus()).isEqualTo(200);
		assertThat(json(accepted).path("status").asString()).isEqualTo("AWAITING_APPROVAL");
		assertThat(holder(swap.askerSlot())).isEqualTo(swap.asker());
		assertThat(holder(swap.colleagueSlot())).isEqualTo(swap.colleague());
		assertThat(swapNotifications(MockTokens.SUPERVISOR_ID, "SUPERVISOR", swap.id()))
				.containsExactly("SWAP_APPROVAL_REQUESTED");

		// The supervisor reads the swap with both names, then approves: now it is applied, and approving again is the same
		MockHttpServletResponse read = mockMvc.perform(get("/api/v1/swaps/" + swap.id())
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andReturn().getResponse();
		assertThat(read.getStatus()).isEqualTo(200);
		assertThat(json(read).path("requesterName").asString()).isEqualTo("Wait Asker");
		MockHttpServletResponse approved = swapAction(swap.id(), "approve", MockTokens.supervisor(), null);
		assertThat(approved.getStatus()).isEqualTo(200);
		assertThat(json(approved).path("status").asString()).isEqualTo("ACCEPTED");
		assertThat(holder(swap.askerSlot())).isEqualTo(swap.colleague());
		assertThat(holder(swap.colleagueSlot())).isEqualTo(swap.asker());
		assertThat(swapAction(swap.id(), "approve", MockTokens.supervisor(), null).getStatus()).isEqualTo(200);
		assertThat(swapNotifications(swap.asker(), "MEMBER", swap.id())).contains("SWAP_APPLIED");
	}

	@Test
	@DisplayName("TC-SCRUM-74-02 the supervisor rejects with a reason: both members see it and nothing has changed")
	void rejectedSwapShowsTheReason() throws Exception {
		approval(true);
		Swap swap = aSwap("Reject");
		swapAction(swap.id(), "accept", MockTokens.bearer(swap.colleague(), "MEMBER"), null);

		assertThat(swapAction(swap.id(), "reject", MockTokens.supervisor(), "{\"reason\":\"  \"}").getStatus())
				.isEqualTo(400);
		MockHttpServletResponse rejected = swapAction(swap.id(), "reject", MockTokens.supervisor(),
				"{\"reason\":\"Both are needed for the Saturday drill.\"}");

		assertThat(rejected.getStatus()).isEqualTo(200);
		for (UUID member : new UUID[] { swap.asker(), swap.colleague() }) {
			JsonNode seen = json(mockMvc.perform(get("/api/v1/swaps/" + swap.id())
							.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(member, "MEMBER")))
					.andExpect(status().isOk()).andReturn().getResponse());
			assertThat(seen.path("status").asString()).isEqualTo("REJECTED");
			assertThat(seen.path("rejectionReason").asString()).isEqualTo("Both are needed for the Saturday drill.");
			assertThat(swapNotifications(member, "MEMBER", swap.id())).contains("SWAP_REJECTED");
		}
		assertThat(holder(swap.askerSlot())).isEqualTo(swap.asker());
		assertThat(holder(swap.colleagueSlot())).isEqualTo(swap.colleague());
		// Rejecting again has one effect; approving after it is refused
		assertThat(swapAction(swap.id(), "reject", MockTokens.supervisor(),
				"{\"reason\":\"Both are needed for the Saturday drill.\"}").getStatus()).isEqualTo(200);
		assertThat(swapAction(swap.id(), "approve", MockTokens.supervisor(), null).getStatus()).isEqualTo(409);
		assertThat(holder(swap.askerSlot())).isEqualTo(swap.asker());
	}

	@Test
	@DisplayName("TC-SCRUM-74-03 approval off: a valid swap is applied at once and the supervisor is only informed")
	void approvalOffAppliesAtOnce() throws Exception {
		Swap swap = aSwap("Off");

		MockHttpServletResponse accepted = swapAction(swap.id(), "accept", MockTokens.bearer(swap.colleague(), "MEMBER"), null);

		assertThat(json(accepted).path("status").asString()).isEqualTo("ACCEPTED");
		assertThat(holder(swap.askerSlot())).isEqualTo(swap.colleague());
		assertThat(swapNotifications(MockTokens.SUPERVISOR_ID, "SUPERVISOR", swap.id())).containsExactly("SWAP_APPLIED");
	}

	/** A driver slot whose driver can't come, two other drivers asked, and approval on. */
	private record CoverAsked(Slot slot, UUID coverId, UUID first, UUID second, Map<UUID, UUID> offers) {
	}

	private CoverAsked twoDriversAskedWithApproval(String prefix, int daysAhead) throws Exception {
		Instant start = SATURDAY.plusDays(daysAhead).atTime(20, 0).atZone(LISBON).toInstant();
		Instant end = SATURDAY.plusDays(daysAhead + 1L).atTime(8, 0).atZone(LISBON).toInstant();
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
		approval(true);
		return new CoverAsked(slot, coverId, first, second, offers);
	}

	@Test
	@DisplayName("TC-SCRUM-74-04 approval on: a cover a member accepts waits for the supervisor, and nobody else can take it meanwhile")
	void coverWaitsForTheSupervisor() throws Exception {
		CoverAsked asked = twoDriversAskedWithApproval("Approval Wait", 21);

		MockHttpServletResponse waiting = coverAction(asked.coverId(), "accept",
				MockTokens.bearer(asked.first(), "MEMBER"), null);

		assertThat(waiting.getStatus()).isEqualTo(202);
		assertThat(coverOf(asked.slot())).containsEntry("status", "AWAITING")
				.containsEntry("awaiting_member_id", asked.first());
		assertThat(confirmedOn(asked.slot())).isZero();
		assertThat(types(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", asked.coverId())))
				.contains("COVER_APPROVAL_REQUESTED");
		MockHttpServletResponse meanwhile = coverAction(asked.coverId(), "accept",
				MockTokens.bearer(asked.second(), "MEMBER"), null);
		assertThat(meanwhile.getStatus()).isEqualTo(409);
		assertThat(json(meanwhile).path("code").asString()).isEqualTo("awaiting_approval");

		MockHttpServletResponse read = mockMvc.perform(get("/api/v1/cover-requests/" + asked.coverId())
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andReturn().getResponse();
		assertThat(Contracts.responseErrors("GET", "/api/v1/cover-requests/{id}", 200, "application/json",
				read.getContentAsString())).isEmpty();
		assertThat(json(read).path("awaitingMemberName").asString()).isEqualTo("Approval Wait First Driver");
	}

	@Test
	@DisplayName("TC-SCRUM-74-04 a rejected cover goes back to the other driver asked, who takes it once the supervisor approves")
	void rejectedCoverGoesBackToTheOthers() throws Exception {
		CoverAsked asked = twoDriversAskedWithApproval("Approval Reject", 28);
		coverAction(asked.coverId(), "accept", MockTokens.bearer(asked.first(), "MEMBER"), null);

		MockHttpServletResponse rejected = coverAction(asked.coverId(), "reject", MockTokens.supervisor(),
				"{\"reason\":\"First is on leave that night.\"}");

		assertThat(rejected.getStatus()).isEqualTo(200);
		assertThat(coverOf(asked.slot())).containsEntry("status", "OPEN").containsEntry("rejection_reason",
				"First is on leave that night.");
		assertThat(offerStatus(asked.offers().get(asked.first()))).isEqualTo("NOT_OFFERED");
		JsonNode told = notified(asked.first(), "MEMBER", asked.coverId()).stream()
				.filter(each -> "COVER_REJECTED".equals(each.path("type").asString())).findFirst().orElseThrow();
		assertThat(told.path("note").asString()).isEqualTo("First is on leave that night.");
		assertThat(types(notified(asked.second(), "MEMBER", asked.coverId())))
				.containsExactly("COVER_REQUESTED", "COVER_REQUESTED");

		// The second driver accepts, the supervisor approves: the slot is theirs, once
		assertThat(coverAction(asked.coverId(), "accept", MockTokens.bearer(asked.second(), "MEMBER"), null)
				.getStatus()).isEqualTo(202);
		assertThat(coverAction(asked.coverId(), "approve", MockTokens.supervisor(), null).getStatus()).isEqualTo(200);
		assertThat(coverAction(asked.coverId(), "approve", MockTokens.supervisor(), null).getStatus()).isEqualTo(200);
		assertThat(coverOf(asked.slot())).containsEntry("status", "FILLED")
				.containsEntry("filled_by_member_id", asked.second());
		assertThat(confirmedOn(asked.slot())).isEqualTo(1);
		assertThat(types(notified(asked.second(), "MEMBER", asked.coverId()))).contains("COVER_APPROVED");
	}

	@Test
	@DisplayName("only the admin changes the approval setting; a member cannot approve")
	void access() throws Exception {
		mockMvc.perform(put("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor())
						.contentType(MediaType.APPLICATION_JSON).content("{\"approvalRequired\":true}"))
				.andExpect(status().isForbidden());
		mockMvc.perform(put("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content("{}"))
				.andExpect(status().isBadRequest());
		MockHttpServletResponse read = mockMvc.perform(get("/api/v1/corps-settings")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andReturn().getResponse();
		assertThat(read.getStatus()).isEqualTo(200);
		assertThat(json(read).path("approvalRequired").asBoolean()).isFalse();
		mockMvc.perform(post("/api/v1/swaps/" + UUID.randomUUID() + "/approve")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isForbidden());
	}

	@Test
	@DisplayName("RN11: with an approving rank above the supervisor's, they may not approve")
	void approvingRank() throws Exception {
		approval(true);
		Swap swap = aSwap("Rank");
		swapAction(swap.id(), "accept", MockTokens.bearer(swap.colleague(), "MEMBER"), null);
		mockMvc.perform(put("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"approvalRequired\":true,\"approvingRank\":\"COMMANDER\"}"))
				.andExpect(status().isOk());

		assertThat(swapAction(swap.id(), "approve", MockTokens.supervisor(), null).getStatus()).isEqualTo(403);
		assertThat(holder(swap.askerSlot())).isEqualTo(swap.asker());
	}

	private record Swap(String id, UUID asker, UUID colleague, UUID askerSlot, UUID colleagueSlot) {
	}

	// Two drivers each on a published shift with a current eligible evaluation, and a swap asked between them
	private Swap aSwap(String prefix) throws Exception {
		UUID asker = member(prefix + " Asker", "DRIVER");
		UUID colleague = member(prefix + " Colleague", "DRIVER");
		Slot a = shift(SlotRole.DRIVER, SWAP_A_START, SWAP_A_END);
		Slot b = shift(SlotRole.DRIVER, SWAP_B_START, SWAP_B_END);
		holds(a, asker, SWAP_A_START, SWAP_A_END);
		holds(b, colleague, SWAP_B_START, SWAP_B_END);
		eligible(a);
		eligible(b);
		String response = mockMvc.perform(post("/api/v1/swaps")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(asker, "MEMBER"))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(a.getId(), b.getId())))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return new Swap(objectMapper.readTree(response).path("id").asString(), asker, colleague, a.getId(), b.getId());
	}

	private void eligible(Slot slot) {
		jdbc.update("""
				UPDATE assignment
				SET evaluation_state = 'EVALUATED', result = 'ELIGIBLE', engine_version = 'REGRAS_V1',
				    evaluated_at = changed_at + interval '1 second', evaluation_event_id = ?
				WHERE slot_id = ? AND status = 'CONFIRMED'
				""", UUID.randomUUID(), slot.getId());
	}

	private void approval(boolean on) throws Exception {
		MockHttpServletResponse response = mockMvc.perform(put("/api/v1/corps-settings")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content("{\"approvalRequired\":%s}".formatted(on)))
				.andExpect(status().isOk())
				.andReturn().getResponse();
		assertThat(Contracts.responseErrors("PUT", "/api/v1/corps-settings", 200, "application/json",
				response.getContentAsString())).isEmpty();
	}

	// POST /api/v1/swaps/{id}/<action>; the answer is checked against the spec
	private MockHttpServletResponse swapAction(String id, String action, String token, String body) throws Exception {
		var request = post("/api/v1/swaps/" + id + "/" + action).header(HttpHeaders.AUTHORIZATION, token);
		if (body != null) {
			request = request.contentType(MediaType.APPLICATION_JSON).content(body);
		}
		MockHttpServletResponse response = mockMvc.perform(request).andReturn().getResponse();
		if (response.getStatus() != 403) {
			assertThat(Contracts.responseErrors("POST", "/api/v1/swaps/{id}/" + action, response.getStatus(),
					"application/json", response.getContentAsString())).isEmpty();
		}
		return response;
	}

	// POST /api/v1/cover-requests/{id}/<action>; the answer is checked against the spec
	private MockHttpServletResponse coverAction(UUID id, String action, String token, String body) throws Exception {
		var request = post("/api/v1/cover-requests/" + id + "/" + action).header(HttpHeaders.AUTHORIZATION, token);
		if (body != null) {
			request = request.contentType(MediaType.APPLICATION_JSON).content(body);
		}
		MockHttpServletResponse response = mockMvc.perform(request).andReturn().getResponse();
		assertThat(Contracts.responseErrors("POST", "/api/v1/cover-requests/{id}/" + action, response.getStatus(),
				"application/json", response.getContentAsString())).isEmpty();
		return response;
	}

	private java.util.List<String> swapNotifications(UUID memberId, String role, String swapId) throws Exception {
		String body = mockMvc.perform(get("/api/v1/notifications")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(memberId, role)))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		assertThat(Contracts.responseErrors("GET", "/api/v1/notifications", 200, "application/json", body)).isEmpty();
		java.util.List<String> found = new java.util.ArrayList<>();
		objectMapper.readTree(body).forEach(each -> {
			if (swapId.equals(each.path("swapRequestId").asString(""))) {
				found.add(each.path("type").asString());
			}
		});
		return found;
	}

	private UUID holder(UUID slotId) {
		return jdbc.queryForObject("SELECT member_id FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'",
				UUID.class, slotId);
	}

	private int confirmedOn(Slot slot) {
		return jdbc.queryForObject("SELECT count(*) FROM assignment WHERE slot_id = ? AND status = 'CONFIRMED'",
				Integer.class, slot.getId());
	}

	private JsonNode json(MockHttpServletResponse response) throws Exception {
		return objectMapper.readTree(response.getContentAsString());
	}
}
