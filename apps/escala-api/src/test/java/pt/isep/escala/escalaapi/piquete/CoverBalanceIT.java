package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;

/**
 * A member's private cover balance (SCRUM-82, RF44): covers given and received in the last 12 months, seen only by
 * the member, and a Hide that holds on every device. Synthetic data only.
 */
class CoverBalanceIT extends CoverITSupport {

	private static final String PATH = "/api/v1/members/{id}/cover-balance";

	@Test
	@DisplayName("TC-SCRUM-82-01 a member who gave 3 covers and received 1 in the last 12 months sees 3 and 1")
	void givenAndReceived() throws Exception {
		UUID me = member("Balance Giver", "DRIVER");
		UUID other = member("Balance Other", "DRIVER");
		Instant now = Instant.now();
		filled(me, other, now.minus(Duration.ofDays(2)));
		filled(me, other, now.minus(Duration.ofDays(100)));
		filled(me, null, now.minus(Duration.ofDays(300)));
		filled(other, me, now.minus(Duration.ofDays(30)));

		JsonNode balance = read(me, me, 200);

		assertThat(balance.path("given").asLong()).isEqualTo(3);
		assertThat(balance.path("received").asLong()).isEqualTo(1);
		assertThat(balance.path("hidden").asBoolean()).isFalse();
		// The other member's own balance is the mirror of it, and only theirs
		assertThat(read(other, other, 200).path("given").asLong()).isEqualTo(1);
	}

	@Test
	@DisplayName("TC-SCRUM-82-01 a cover accepted in the app counts for the member who covers and the one covered")
	void aRealCoverCounts() throws Exception {
		UUID vacated = member("Balance Vacated Driver", "DRIVER");
		UUID taker = member("Balance Taker Driver", "DRIVER");
		Instant start = SATURDAY.plusDays(49).atTime(20, 0).atZone(LISBON).toInstant();
		Slot slot = shift(SlotRole.DRIVER, start, start.plus(Duration.ofHours(12)));
		holds(slot, vacated, start, start.plus(Duration.ofHours(12)));
		cannotCome(slot);
		UUID coverId = (UUID) coverOf(slot).get("id");
		Map<UUID, UUID> offers = offersOf(coverId);
		answer(offers.get(taker), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10)).until(() -> "OFFERED".equals(offerStatus(offers.get(taker))));

		mockMvc.perform(post("/api/v1/cover-requests/" + coverId + "/accept")
				.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(taker, "MEMBER")));

		assertThat(read(taker, taker, 200).path("given").asLong()).isEqualTo(1);
		assertThat(read(vacated, vacated, 200).path("received").asLong()).isEqualTo(1);
	}

	@Test
	@DisplayName("TC-SCRUM-82-02 nobody else sees a member's balance, the supervisor and the admin included: 404")
	void onlyTheMember() throws Exception {
		UUID me = member("Balance Private", "DRIVER");
		UUID colleague = member("Balance Colleague", "DRIVER");

		for (String token : new String[] { MockTokens.bearer(colleague, "MEMBER"), MockTokens.supervisor(),
				MockTokens.admin() }) {
			MockHttpServletResponse seen = mockMvc.perform(get("/api/v1/members/" + me + "/cover-balance")
					.header(HttpHeaders.AUTHORIZATION, token)).andReturn().getResponse();
			assertThat(seen.getStatus()).isEqualTo(404);
			assertThat(seen.getContentAsString()).doesNotContain("given");
			MockHttpServletResponse hidden = mockMvc.perform(put("/api/v1/members/" + me + "/cover-balance")
					.header(HttpHeaders.AUTHORIZATION, token).contentType(MediaType.APPLICATION_JSON)
					.content("{\"hidden\":true}")).andReturn().getResponse();
			assertThat(hidden.getStatus()).isEqualTo(404);
		}
		assertThat(read(me, me, 200).path("hidden").asBoolean()).isFalse();
		assertThat(mockMvc.perform(get("/api/v1/members/" + me + "/cover-balance")).andReturn().getResponse()
				.getStatus()).isEqualTo(401);
	}

	@Test
	@DisplayName("TC-SCRUM-82-03 Hide holds on every device until Show, and the counting goes on")
	void hideAndShow() throws Exception {
		UUID me = member("Balance Hider", "DRIVER");
		UUID other = member("Balance Hider Other", "DRIVER");

		assertThat(change(me, "{\"hidden\":true}", 200).path("hidden").asBoolean()).isTrue();
		filled(me, other, Instant.now().minus(Duration.ofDays(1)));
		// Another device reads the same answer: still hidden, and the cover counted
		JsonNode later = read(me, me, 200);
		assertThat(later.path("hidden").asBoolean()).isTrue();
		assertThat(later.path("given").asLong()).isEqualTo(1);
		assertThat(change(me, "{\"hidden\":false}", 200).path("hidden").asBoolean()).isFalse();
		change(me, "{}", 400);
		assertThat(read(me, me, 200).path("hidden").asBoolean()).isFalse();
	}

	@Test
	@DisplayName("TC-SCRUM-82-04 a cover 12 months and 1 day old no longer counts, a swap never does, and none is 0 and 0")
	void boundaries() throws Exception {
		UUID me = member("Balance Boundary", "DRIVER");
		UUID other = member("Balance Boundary Other", "DRIVER");
		UUID nobody = member("Balance Nobody", "DRIVER");
		Instant twelveMonths = Instant.now().atZone(LISBON).minusMonths(12).toInstant();
		filled(me, other, twelveMonths.minus(Duration.ofDays(1)));
		filled(other, me, twelveMonths.minus(Duration.ofDays(1)));
		filled(me, other, twelveMonths.plus(Duration.ofHours(1)));
		// A shift that came by a swap changes who holds an assignment of the published week: it is not a cover
		Instant swapped = Instant.now().minus(Duration.ofDays(3));
		Slot slot = shift(SlotRole.DRIVER, swapped, swapped.plus(Duration.ofHours(12)));
		assignments.findById(holds(slot, other, swapped, swapped.plus(Duration.ofHours(12))))
				.ifPresent(assignment -> {
					assignment.giveTo(me);
					assignments.save(assignment);
				});

		JsonNode balance = read(me, me, 200);
		assertThat(balance.path("given").asLong()).isEqualTo(1);
		assertThat(balance.path("received").asLong()).isZero();
		JsonNode none = read(nobody, nobody, 200);
		assertThat(none.path("given").asLong()).isZero();
		assertThat(none.path("received").asLong()).isZero();
	}

	// A cover request for a shift the day after filledAt, filled by `by` then; vacated is whose slot it was
	private void filled(UUID by, UUID vacated, Instant filledAt) {
		Instant start = filledAt.plus(Duration.ofDays(1));
		Slot slot = shift(SlotRole.DRIVER, start, start.plus(Duration.ofHours(12)));
		UUID piquete = jdbc.queryForObject("SELECT piquete_id FROM slot WHERE id = ?", UUID.class, slot.getId());
		jdbc.update("""
				INSERT INTO cover_request (id, slot_id, piquete_id, role, starts_at, ends_at, vacated_member_id, reason,
				    status, opened_at, filled_by_member_id, filled_at)
				VALUES (gen_random_uuid(), ?, ?, 'DRIVER', ?, ?, ?, 'CANNOT_COME', 'FILLED', ?, ?, ?)
				""", slot.getId(), piquete, java.sql.Timestamp.from(start),
				java.sql.Timestamp.from(start.plus(Duration.ofHours(12))), vacated,
				java.sql.Timestamp.from(filledAt.minus(Duration.ofMinutes(5))), by, java.sql.Timestamp.from(filledAt));
	}

	private JsonNode read(UUID viewer, UUID member, int expected) throws Exception {
		MockHttpServletResponse response = mockMvc.perform(get("/api/v1/members/" + member + "/cover-balance")
				.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(viewer, "MEMBER"))).andReturn().getResponse();
		assertThat(response.getStatus()).isEqualTo(expected);
		assertThat(Contracts.responseErrors("GET", PATH, expected, "application/json", response.getContentAsString()))
				.isEmpty();
		return objectMapper.readTree(response.getContentAsString());
	}

	private JsonNode change(UUID member, String body, int expected) throws Exception {
		MockHttpServletResponse response = mockMvc.perform(put("/api/v1/members/" + member + "/cover-balance")
				.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(member, "MEMBER"))
				.contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse();
		assertThat(response.getStatus()).isEqualTo(expected);
		assertThat(Contracts.responseErrors("PUT", PATH, expected, "application/json", response.getContentAsString()))
				.isEmpty();
		return objectMapper.readTree(response.getContentAsString());
	}
}
