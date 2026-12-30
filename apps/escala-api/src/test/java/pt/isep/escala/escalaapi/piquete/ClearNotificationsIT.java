package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.notification.Notifications;
import tools.jackson.databind.JsonNode;

/**
 * SCRUM-228: a member clears their own notifications, one or all, and takes it back. What needs their answer stays, and
 * so does what arrives meanwhile. The supervisor's approvals are in SupervisorApprovalIT. Synthetic data only.
 */
class ClearNotificationsIT extends CoverITSupport {

	/** Away from the other cover tests' Saturdays. */
	private static final Instant START = SATURDAY.plusDays(400).atTime(8, 0).atZone(LISBON).toInstant();

	private static final Instant END = START.plus(Duration.ofHours(12));

	private static final Instant YESTERDAY = Instant.now().minus(Duration.ofDays(1)).truncatedTo(ChronoUnit.SECONDS);

	private static final String ADDED = "ADDED_TO_SHIFT";

	@Autowired
	Notifications notifications;

	@Autowired
	PlatformTransactionManager transactions;

	private UUID ana;

	@BeforeEach
	void aMemberOfTheirOwn() throws Exception {
		ana = member("Clear Ana", "DRIVER", "CREW_MEMBER");
	}

	// ---- One, all and undo ----

	@Test
	@DisplayName("TC-SCRUM-228-01 clearing one takes it off the member's list on every device, the others stay, and the row is kept")
	void clearsOne() throws Exception {
		UUID first = told(ana, YESTERDAY, false);
		UUID second = told(ana, YESTERDAY.plusSeconds(1), false);

		assertThat(clear(second.toString(), as(ana)).getStatus()).isEqualTo(200);

		assertThat(listOf(ana)).containsExactly(first.toString());
		assertThat(rowsOf(ana)).isEqualTo(2);
	}

	@Test
	@DisplayName("TC-SCRUM-228-02 clearing all empties the list, with the ones older than the 50 it shows, and the rows are kept")
	void clearsAllAlsoTheOlderOnes() throws Exception {
		for (int i = 0; i < 60; i++) {
			told(ana, YESTERDAY.plusSeconds(i), i % 2 == 0);
		}
		List<JsonNode> shown = notificationsOf(ana, "MEMBER");
		assertThat(shown).hasSize(50);

		clearedAll(ana, newest(shown));

		assertThat(listOf(ana)).isEmpty();
		assertThat(rowsOf(ana)).isEqualTo(60);
		UUID next = told(ana, Instant.now(), false);
		assertThat(listOf(ana)).containsExactly(next.toString());
	}

	@Test
	@DisplayName("TC-SCRUM-228-05 undoing a clear brings the same ones back, in the same order, and unread if they were unread")
	void undoes() throws Exception {
		told(ana, YESTERDAY, true);
		told(ana, YESTERDAY.plusSeconds(1), false);
		UUID clearedBefore = told(ana, YESTERDAY.plusSeconds(2), false);
		told(ana, YESTERDAY.plusSeconds(3), false);
		clear(clearedBefore.toString(), as(ana));
		List<JsonNode> before = notificationsOf(ana, "MEMBER");

		String all = clearedAll(ana, newest(before));
		UUID arrived = told(ana, Instant.now(), false);
		// What is not on the list is not marked as read
		assertThat(notificationCall("/read", "/read", as(ana), null).getStatus()).isEqualTo(204);
		undo(ana, all);

		List<JsonNode> after = notificationsOf(ana, "MEMBER");
		assertThat(after.get(0).path("id").asString()).isEqualTo(arrived.toString());
		assertThat(after.subList(1, after.size())).isEqualTo(before);

		// Once more changes nothing
		undo(ana, all);
		assertThat(notificationsOf(ana, "MEMBER")).isEqualTo(after);
	}

	@Test
	@DisplayName("TC-SCRUM-228-05 one cleared on a second device after \"Clear all\": undoing it brings back only that one")
	void undoesOneThatLeftWithTheOthers() throws Exception {
		told(ana, YESTERDAY, false);
		UUID second = told(ana, YESTERDAY.plusSeconds(1), false);
		String all = clearedAll(ana, newest(notificationsOf(ana, "MEMBER")));

		MockHttpServletResponse again = clear(second.toString(), as(ana));

		assertThat(again.getStatus()).isEqualTo(200);
		String one = json(again).path("clearedAt").asString();
		assertThat(one).isNotEqualTo(all);
		undo(ana, one);
		assertThat(listOf(ana)).containsExactly(second.toString());
	}

	// ---- What arrives meanwhile (AC4) ----

	@Test
	@DisplayName("TC-SCRUM-228-04 clearing all goes up to the newest one seen, to the microsecond")
	void whatArrivedAfterStays() throws Exception {
		Instant newest = YESTERDAY.plus(123_456, ChronoUnit.MICROS);
		told(ana, newest.minus(1, ChronoUnit.MICROS), false);
		told(ana, newest, false);
		String seen = newest(notificationsOf(ana, "MEMBER"));
		UUID after = told(ana, newest.plus(1, ChronoUnit.MICROS), false);

		clearedAll(ana, seen);

		assertThat(listOf(ana)).containsExactly(after.toString());
	}

	@Test
	@DisplayName("TC-SCRUM-228-04 one being written while \"Clear all\" runs stays, even with the moment of the newest one seen")
	void oneBeingWrittenStays() throws Exception {
		told(ana, YESTERDAY, false);
		String seen = newest(notificationsOf(ana, "MEMBER"));

		// The insert is not committed yet when the clear runs, on another connection
		UUID arriving = new TransactionTemplate(transactions).execute(open -> {
			UUID id = told(ana, YESTERDAY, false);
			try (ExecutorService other = Executors.newSingleThreadExecutor()) {
				other.submit(() -> clearedAll(ana, seen)).get();
			} catch (Exception e) {
				throw new IllegalStateException(e);
			}
			return id;
		});

		assertThat(listOf(ana)).containsExactly(arriving.toString());
	}

	@Test
	@DisplayName("TC-SCRUM-228-04 a notification sent at the same instant as \"Clear all\", 30 times: it always stays, unread")
	void oneSentAtTheSameInstantStays() throws Exception {
		CyclicBarrier together = new CyclicBarrier(2);
		try (ExecutorService other = Executors.newSingleThreadExecutor()) {
			for (int round = 0; round < 30; round++) {
				told(ana, Instant.now(), false);
				String seen = newest(notificationsOf(ana, "MEMBER"));
				Future<?> sent = other.submit(() -> {
					together.await();
					notifications.weeklySchedulePublished(ana, "2028-W01", 1);
					return null;
				});
				together.await();
				clearedAll(ana, seen);
				sent.get();

				List<JsonNode> left = notificationsOf(ana, "MEMBER");
				assertThat(types(left)).as("round %d", round).containsExactly("WEEKLY_SCHEDULE_PUBLISHED");
				assertThat(left.get(0).path("read").asBoolean()).isFalse();
				clearedAll(ana, newest(left));
			}
		}
	}

	// ---- What needs an answer (AC3) ----

	@Test
	@DisplayName("TC-SCRUM-228-03 a request to cover stays until it is answered or closed, also while the driver is checked again")
	void aCoverStays() throws Exception {
		DriverCover cover = aDriverCantCome();
		UUID other = cover.away();
		answer(cover.offers().get(cover.free()), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10)).until(() -> "OFFERED".equals(offerStatus(cover.offers().get(cover.free()))));
		String asked = only(cover.free(), "COVER_REQUESTED");
		assertStays(cover.free(), asked);

		// Their other shifts changed: they are checked again, and are not told twice (SCRUM-204)
		jdbc.update("UPDATE cover_offer SET status = 'CHECKING' WHERE cover_request_id = ? AND member_id = ?",
				cover.coverId(), cover.free());
		assertStays(cover.free(), asked);

		// No longer free at that time: nothing to answer. Then free again, for the rest of the test
		String withdrawn = "UPDATE cover_offer SET withdrawn_reason = %s, withdrawn_at = %s WHERE cover_request_id = ? "
				+ "AND member_id = ?";
		jdbc.update(withdrawn.formatted("'UNAVAILABLE'", "now()"), cover.coverId(), cover.free());
		assertCanBeCleared(cover.free(), asked);
		jdbc.update(withdrawn.formatted("NULL", "NULL"), cover.coverId(), cover.free());
		assertStays(cover.free(), asked);

		// Someone else has it. The question is over even without the notification that said so
		jdbc.update("UPDATE cover_request SET status = 'FILLED', filled_by_member_id = ?, filled_at = now() WHERE id = ?",
				other, cover.coverId());
		assertCanBeCleared(cover.free(), asked);
	}

	@Test
	@DisplayName("TC-SCRUM-228-03 a request to cover answered \"Not this time\", which marks it as read, can be cleared")
	void aReadCoverCanBeCleared() throws Exception {
		DriverCover cover = aDriverCantCome();
		answer(cover.offers().get(cover.free()), "ELIGIBLE");
		await().atMost(Duration.ofSeconds(10)).until(() -> "OFFERED".equals(offerStatus(cover.offers().get(cover.free()))));
		String asked = only(cover.free(), "COVER_REQUESTED");
		assertStays(cover.free(), asked);

		assertThat(notificationCall("/{id}/read", "/" + asked + "/read", as(cover.free()), null).getStatus()).isEqualTo(204);

		assertCanBeCleared(cover.free(), asked);
	}

	@Test
	@DisplayName("TC-SCRUM-228-03 a swap asked of the member stays until they answer it, or one of the shifts starts")
	void aSwapStays() throws Exception {
		UUID bruno = member("Clear Bruno", "DRIVER");
		UUID declined = swapAsked(bruno, ana);
		String asked = only(ana, "SWAP_REQUESTED");
		assertStays(ana, asked);

		String starts = "UPDATE swap_request SET colleague_starts_at = ? WHERE id = ?";
		jdbc.update(starts, Timestamp.from(YESTERDAY), declined);
		assertCanBeCleared(ana, asked);
		jdbc.update(starts, Timestamp.from(START), declined);
		assertStays(ana, asked);

		mockMvc.perform(post("/api/v1/swaps/" + declined + "/decline").header(HttpHeaders.AUTHORIZATION, as(ana)))
				.andExpect(status().isOk());
		assertCanBeCleared(ana, asked);
	}

	@Test
	@DisplayName("TC-SCRUM-228-03 a swap that the rules refused has nothing left to answer, so it can be cleared")
	void aRefusedSwapCanBeCleared() throws Exception {
		UUID bruno = member("Clear Bruno", "DRIVER");
		UUID swap = swapAsked(bruno, ana);
		String asked = only(ana, "SWAP_REQUESTED");
		mockMvc.perform(post("/api/v1/swaps/" + swap + "/accept").header(HttpHeaders.AUTHORIZATION, as(ana)))
				.andExpect(status().isAccepted());
		assertStays(ana, asked);

		jdbc.update("UPDATE swap_check SET evaluation_state = 'EVALUATED', result = 'INELIGIBLE', violated_rules = 'RN07', "
				+ "evaluated_at = now() WHERE swap_request_id = ? AND member_id = ?", swap, ana);

		assertCanBeCleared(ana, asked);
	}

	@Test
	@DisplayName("TC-SCRUM-228-03 \"Are you coming?\" stays until it is answered or the shift ends")
	void aConfirmationStays() throws Exception {
		Slot slot = shift(SlotRole.DRIVER, START, END);
		holds(slot, ana, START, END);
		notifications.shiftConfirmation(ana, "2028-W01", slot.getPiquete().getId(), slot.getId(), START, END);
		String asked = only(ana, "SHIFT_CONFIRMATION_REQUESTED");
		assertStays(ana, asked);

		String ends = "UPDATE notification SET ends_at = ? WHERE id = ?";
		jdbc.update(ends, Timestamp.from(YESTERDAY), UUID.fromString(asked));
		assertCanBeCleared(ana, asked);
		jdbc.update(ends, Timestamp.from(END), UUID.fromString(asked));

		mockMvc.perform(post("/api/v1/slots/" + slot.getId() + "/presence").header(HttpHeaders.AUTHORIZATION, as(ana))
						.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"COMING\"}"))
				.andExpect(status().isAccepted());
		assertCanBeCleared(ana, asked);
	}

	@Test
	@DisplayName("TC-SCRUM-228-03 \"Are you coming?\" of a shift the member is not on now is off the list, and comes back with the shift after \"Clear all\"")
	void aHiddenConfirmationStays() throws Exception {
		Slot slot = shift(SlotRole.DRIVER, START, END);
		UUID assignment = holds(slot, ana, START, END);
		notifications.shiftConfirmation(ana, "2028-W01", slot.getPiquete().getId(), slot.getId(), START, END);
		String asked = only(ana, "SHIFT_CONFIRMATION_REQUESTED");
		jdbc.update("UPDATE assignment SET status = 'CANCELLED' WHERE id = ?", assignment);
		told(ana, Instant.now(), false);
		List<JsonNode> shown = notificationsOf(ana, "MEMBER");
		assertThat(types(shown)).containsExactly(ADDED);

		clearedAll(ana, newest(shown));

		assertThat(listOf(ana)).isEmpty();
		jdbc.update("UPDATE assignment SET status = 'CONFIRMED' WHERE id = ?", assignment);
		assertThat(listOf(ana)).containsExactly(asked);
	}

	// ---- Only one's own (AC7), and what is not a moment ----

	@Test
	@DisplayName("TC-SCRUM-228-07 another member's notification answers 404, their clear is not undone, and nothing changes")
	void onlyOnesOwn() throws Exception {
		UUID bruno = member("Clear Bruno", "DRIVER");
		UUID his = told(bruno, YESTERDAY, false);
		UUID cleared = told(bruno, YESTERDAY.plusSeconds(1), false);
		String moment = json(clear(cleared.toString(), as(bruno))).path("clearedAt").asString();

		assertThat(clear(his.toString(), as(ana)).getStatus()).isEqualTo(404);
		assertThat(clear(cleared.toString(), as(ana)).getStatus()).isEqualTo(404);
		assertThat(clear(UUID.randomUUID().toString(), as(ana)).getStatus()).isEqualTo(404);
		undo(ana, moment);
		clearedAll(ana, Instant.now().toString());

		assertThat(listOf(bruno)).containsExactly(his.toString());
	}

	@ParameterizedTest(name = "POST {0} {1}: {2} {3}")
	@CsvSource(quoteCharacter = '`', value = {
			"/clear, {}, upTo, required",
			"/clear, {\"upTo\":\"yesterday\"}, upTo, invalid",
			"/clear, , body, not_readable",
			"/clear/undo, {}, clearedAt, required",
			"/clear/undo, {\"clearedAt\":\"yesterday\"}, clearedAt, invalid"})
	@DisplayName("TC-SCRUM-228-08 without a moment, or with one that cannot be read, the answer is 400 with the field, and nothing changes")
	void needsAMoment(String path, String body, String field, String code) throws Exception {
		UUID one = told(ana, YESTERDAY, false);

		MockHttpServletResponse refused = notificationCall(path, path, as(ana), body);

		assertThat(refused.getStatus()).isEqualTo(400);
		assertThat(json(refused).path("errors").path(0).path("field").asString()).isEqualTo(field);
		assertThat(json(refused).path("errors").path(0).path("code").asString()).isEqualTo(code);
		assertThat(listOf(ana)).containsExactly(one.toString());
	}

	// ---- Helpers ----

	/** It says that it needs an answer, is refused with 409, and stays when all is cleared. */
	private void assertStays(UUID memberId, String id) throws Exception {
		List<JsonNode> shown = notificationsOf(memberId, "MEMBER");
		assertThat(needsAnswer(shown, id)).isTrue();
		MockHttpServletResponse refused = clear(id, as(memberId));
		assertThat(refused.getStatus()).isEqualTo(409);
		assertThat(json(refused).path("errors").path(0).path("code").asString()).isEqualTo("needs_answer");
		clearedAll(memberId, newest(shown));
		assertThat(listOf(memberId)).containsExactly(id);
	}

	/** It says that it needs no answer, and leaves the list alone and with all; then it is put back. */
	private void assertCanBeCleared(UUID memberId, String id) throws Exception {
		List<JsonNode> shown = notificationsOf(memberId, "MEMBER");
		assertThat(needsAnswer(shown, id)).isFalse();
		MockHttpServletResponse cleared = clear(id, as(memberId));
		assertThat(cleared.getStatus()).isEqualTo(200);
		assertThat(listOf(memberId)).doesNotContain(id);
		undo(memberId, json(cleared).path("clearedAt").asString());
		assertThat(listOf(memberId)).contains(id);
		String all = clearedAll(memberId, newest(shown));
		assertThat(listOf(memberId)).isEmpty();
		undo(memberId, all);
	}

	private static boolean needsAnswer(List<JsonNode> shown, String id) {
		return shown.stream().filter(each -> id.equals(each.path("id").asString())).findFirst().orElseThrow()
				.path("needsAnswer").asBoolean();
	}

	private UUID told(UUID memberId, Instant createdAt, boolean read) {
		UUID id = UUID.randomUUID();
		Timestamp at = Timestamp.from(createdAt);
		jdbc.update("INSERT INTO notification (id, member_id, type, week, created_at, read_at) VALUES (?, ?, ?, '2028-W01', ?, ?)",
				id, memberId, ADDED, at, read ? at : null);
		return id;
	}

	// The colleague's shift is a week after
	private UUID swapAsked(UUID asker, UUID colleague) throws Exception {
		Slot wanted = shift(SlotRole.DRIVER, START, END);
		Slot given = shift(SlotRole.DRIVER, START.plus(Duration.ofDays(7)), END.plus(Duration.ofDays(7)));
		holds(wanted, asker, START, END);
		holds(given, colleague, START.plus(Duration.ofDays(7)), END.plus(Duration.ofDays(7)));
		String response = mockMvc.perform(post("/api/v1/swaps").header(HttpHeaders.AUTHORIZATION, as(asker))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"requesterSlotId\":\"%s\",\"colleagueSlotId\":\"%s\"}".formatted(wanted.getId(), given.getId())))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return UUID.fromString(objectMapper.readTree(response).path("id").asString());
	}

	private String only(UUID memberId, String type) throws Exception {
		List<JsonNode> shown = notificationsOf(memberId, "MEMBER");
		assertThat(types(shown)).containsExactly(type);
		return shown.get(0).path("id").asString();
	}

	// The createdAt of the newest one, exactly as the list gave it
	private static String newest(List<JsonNode> shown) {
		return shown.get(0).path("createdAt").asString();
	}

	private String clearedAll(UUID memberId, String upTo) throws Exception {
		MockHttpServletResponse response = notificationCall("/clear", "/clear", as(memberId),
				"{\"upTo\":\"%s\"}".formatted(upTo));
		assertThat(response.getStatus()).isEqualTo(200);
		return json(response).path("clearedAt").asString();
	}

	private void undo(UUID memberId, String clearedAt) throws Exception {
		assertThat(notificationCall("/clear/undo", "/clear/undo", as(memberId),
				"{\"clearedAt\":\"%s\"}".formatted(clearedAt)).getStatus()).isEqualTo(204);
	}

	private List<String> listOf(UUID memberId) throws Exception {
		List<String> ids = new ArrayList<>();
		notificationsOf(memberId, "MEMBER").forEach(each -> ids.add(each.path("id").asString()));
		return ids;
	}

	private long rowsOf(UUID memberId) {
		return jdbc.queryForObject("SELECT count(*) FROM notification WHERE member_id = ?", Long.class, memberId);
	}

	private static String as(UUID memberId) {
		return MockTokens.bearer(memberId, "MEMBER");
	}

	private JsonNode json(MockHttpServletResponse response) throws Exception {
		return objectMapper.readTree(response.getContentAsString());
	}
}
