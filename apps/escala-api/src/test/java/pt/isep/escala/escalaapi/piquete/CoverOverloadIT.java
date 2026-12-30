package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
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
 * The supervisor's warning when a member covers too often (SCRUM-83, RF45): more than twice the corps' average of the
 * month and at least 3 covers, once per member per month, to supervisors only. Synthetic data only.
 */
class CoverOverloadIT extends CoverITSupport {

	@Test
	@DisplayName("TC-SCRUM-83-01/03/04 a member over twice the month's average is named to the supervisor once, and never told")
	void warnsTheSupervisorOnce() throws Exception {
		UUID ana = member("Overload Ana", "DRIVER");
		// Enough covers this month for one more to go over twice the average, whatever the other tests filled
		int before = coversToGoOver(ana);
		for (int i = 0; i < before; i++) {
			filled(ana, Instant.now().minus(Duration.ofMinutes(5 + i)));
		}

		takesARealCover(ana, 56);

		String month = YearMonth.now(LISBON).getMonth().getDisplayName(TextStyle.FULL, Locale.ENGLISH);
		List<JsonNode> warned = overloads(MockTokens.SUPERVISOR_ID, "SUPERVISOR", "Overload Ana");
		assertThat(warned).hasSize(1);
		assertThat(warned.getFirst().path("note").asString()).startsWith(
				"Overload Ana has covered %d shifts in %s, more than twice the corps' average (".formatted(before + 1, month))
				.endsWith("). Consider asking other members.");
		assertThat(warned.getFirst().path("shiftCount").asInt()).isEqualTo(before + 1);
		assertThat(warned.getFirst().path("overload").path("month").asString()).isEqualTo(YearMonth.now(LISBON).toString());

		// AC3: one more cover the same month sends no second warning
		takesARealCover(ana, 63);
		assertThat(overloads(MockTokens.SUPERVISOR_ID, "SUPERVISOR", "Overload Ana")).hasSize(1);

		// AC4: the member is never told, and the rule's settings answer 403 to a member
		assertThat(overloads(ana, "MEMBER", "")).isEmpty();
		mockMvc.perform(get("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(ana, "MEMBER")))
				.andExpect(status().isForbidden());
	}

	@Test
	@DisplayName("TC-SCRUM-83-02 a member with fewer than 3 covers in the month is never warned about")
	void belowTheMinimum() throws Exception {
		UUID rui = member("Overload Rui", "DRIVER");
		filled(rui, Instant.now().minus(Duration.ofMinutes(5)));

		takesARealCover(rui, 70);

		assertThat(overloads(MockTokens.SUPERVISOR_ID, "SUPERVISOR", "Overload Rui")).isEmpty();
	}

	@Test
	@DisplayName("the admin sets the multiple and the minimum for the corps; out of range is 400")
	void theAdminSetsTheRule() throws Exception {
		try {
			theRuleChanges();
		} finally {
			settings("{\"approvalRequired\":false,\"overloadMultiple\":2,\"overloadMinimum\":3}", 200);
		}
	}

	private void theRuleChanges() throws Exception {
		JsonNode changed = settings("{\"approvalRequired\":false,\"overloadMultiple\":2.5,\"overloadMinimum\":4}", 200);
		assertThat(changed.path("overloadMultiple").asDouble()).isEqualTo(2.5);
		assertThat(changed.path("overloadMinimum").asInt()).isEqualTo(4);
		// Left out, they stay as they are
		assertThat(settings("{\"approvalRequired\":false}", 200).path("overloadMinimum").asInt()).isEqualTo(4);
		settings("{\"approvalRequired\":false,\"overloadMultiple\":0.5}", 400);
		settings("{\"approvalRequired\":false,\"overloadMultiple\":2.55}", 400);
		settings("{\"approvalRequired\":false,\"overloadMinimum\":0}", 400);
		settings("{\"approvalRequired\":false,\"overloadMultiple\":10.5,\"overloadMinimum\":32}", 400);

		JsonNode back = settings("{\"approvalRequired\":false,\"overloadMultiple\":2,\"overloadMinimum\":3}", 200);
		assertThat(back.path("overloadMultiple").asDouble()).isEqualTo(2.0);
		assertThat(back.path("overloadMinimum").asInt()).isEqualTo(3);
	}

	// The smallest number of covers before one more, so that (n + 1) x corps > 2 x (total + n + 1), and at least 2
	private int coversToGoOver(UUID memberId) {
		YearMonth month = YearMonth.now(LISBON);
		Instant from = month.atDay(1).atStartOfDay(LISBON).toInstant();
		Long total = jdbc.queryForObject("SELECT count(*) FROM cover_request WHERE status = 'FILLED' AND filled_at >= ?",
				Long.class, Timestamp.from(from));
		Long corps = jdbc.queryForObject("SELECT count(*) FROM member WHERE active AND roster_status = 'ACTIVE_ROSTER' "
				+ "AND access_role <> 'ADMIN'", Long.class);
		assertThat(memberId).isNotNull();
		assertThat(corps).isGreaterThan(2);
		int before = 2;
		// Two more real covers are filled by the test, by Ana: the first must be the one that goes over
		while ((before + 1) * corps <= 2 * (total + before + 1)) {
			before++;
		}
		return before;
	}

	// A driver's slot, days ahead, that its driver can't come to, taken by this member in the app
	private void takesARealCover(UUID memberId, int daysAhead) throws Exception {
		UUID vacated = member("Overload Vacated " + daysAhead, "DRIVER");
		Instant start = SATURDAY.plusDays(daysAhead).atTime(20, 0).atZone(LISBON).toInstant();
		Slot slot = shift(SlotRole.DRIVER, start, start.plus(Duration.ofHours(12)));
		holds(slot, vacated, start, start.plus(Duration.ofHours(12)));
		cannotCome(slot);
		UUID coverId = (UUID) coverOf(slot).get("id");
		Map<UUID, UUID> offers = offersOf(coverId);
		answer(offers.get(memberId), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10)).until(() -> "OFFERED".equals(offerStatus(offers.get(memberId))));
		mockMvc.perform(post("/api/v1/cover-requests/" + coverId + "/accept")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(memberId, "MEMBER")))
				.andExpect(status().isOk());
	}

	// A cover this member filled at that time, of a slot of nobody's
	private void filled(UUID by, Instant filledAt) {
		Instant start = filledAt.plus(Duration.ofDays(1));
		Slot slot = shift(SlotRole.DRIVER, start, start.plus(Duration.ofHours(12)));
		UUID piquete = jdbc.queryForObject("SELECT piquete_id FROM slot WHERE id = ?", UUID.class, slot.getId());
		jdbc.update("""
				INSERT INTO cover_request (id, slot_id, piquete_id, role, starts_at, ends_at, reason, status, opened_at,
				    filled_by_member_id, filled_at)
				VALUES (gen_random_uuid(), ?, ?, 'DRIVER', ?, ?, 'CANNOT_COME', 'FILLED', ?, ?, ?)
				""", slot.getId(), piquete, Timestamp.from(start), Timestamp.from(start.plus(Duration.ofHours(12))),
				Timestamp.from(filledAt.minus(Duration.ofMinutes(1))), by, Timestamp.from(filledAt));
	}

	// The COVER_OVERLOAD notifications this member got whose sentence names this name
	private List<JsonNode> overloads(UUID memberId, String role, String name) throws Exception {
		String body = mockMvc.perform(get("/api/v1/notifications")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(memberId, role)))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		assertThat(Contracts.responseErrors("GET", "/api/v1/notifications", 200, "application/json", body)).isEmpty();
		List<JsonNode> found = new ArrayList<>();
		objectMapper.readTree(body).forEach(each -> {
			if ("COVER_OVERLOAD".equals(each.path("type").asString()) && each.path("note").asString("").contains(name)) {
				found.add(each);
			}
		});
		return found;
	}

	private JsonNode settings(String body, int expected) throws Exception {
		MockHttpServletResponse response = mockMvc.perform(put("/api/v1/corps-settings")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andReturn().getResponse();
		assertThat(response.getStatus()).isEqualTo(expected);
		assertThat(Contracts.responseErrors("PUT", "/api/v1/corps-settings", expected, "application/json",
				response.getContentAsString())).isEmpty();
		return objectMapper.readTree(response.getContentAsString());
	}
}
