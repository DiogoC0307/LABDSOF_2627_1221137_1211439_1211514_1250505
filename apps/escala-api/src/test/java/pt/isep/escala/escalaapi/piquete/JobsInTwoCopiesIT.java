package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.scheduling.TwoCopies;

/**
 * SCRUM-215: with two copies of the API, a scheduled job that both start at the same moment has its effect once, and
 * neither of them fails. Synthetic data only.
 */
class JobsInTwoCopiesIT extends CoverITSupport {

	/** Every job here ends by telling someone: with this held, a copy stops with its changes made and not yet stored. */
	private static final String NOTIFICATIONS = "LOCK TABLE notification IN SHARE MODE";

	@Autowired
	ShiftConfirmationService confirmations;

	@Test
	@DisplayName("TC-SCRUM-215-01 two copies ask who comes at the same moment: the member is asked once")
	void oneReminder() throws Exception {
		UUID member = member("Reminder Crew Member", "CREW_MEMBER");
		heldFrom(Instant.now().plus(Duration.ofHours(20)), member);

		try (TwoCopies copies = TwoCopies.stoppedBy(jdbc, NOTIFICATIONS)) {
			copies.run(confirmations::dispatchDuePromptsInOneCopy);
		}

		assertThat(types(notificationsOf(member, "MEMBER"))).containsExactly("SHIFT_CONFIRMATION_REQUESTED");
		confirmations.dispatchDuePromptsInOneCopy();
		assertThat(types(notificationsOf(member, "MEMBER"))).as("the next run").containsExactly("SHIFT_CONFIRMATION_REQUESTED");
	}

	@Test
	@DisplayName("TC-SCRUM-215-04 two copies find at the same moment that a member did not answer: one cover request, everyone told once")
	void oneSlotOpened() throws Exception {
		UUID member = member("Silent Crew Member", "CREW_MEMBER");
		Slot slot = heldFrom(Instant.now().plus(Duration.ofHours(3)), member);
		jdbc.update("UPDATE slot SET confirmation_prompt_sent_at = ? WHERE id = ?",
				Timestamp.from(Instant.now().minus(Duration.ofHours(20))), slot.getId());

		try (TwoCopies copies = TwoCopies.stoppedBy(jdbc, NOTIFICATIONS)) {
			copies.run(confirmations::expireUnansweredInOneCopy);
		}

		UUID cover = (UUID) coverOf(slot).get("id"); // one row, or this fails
		assertThat(types(notificationsOf(member, "MEMBER"))).containsExactly("SHIFT_CONFIRMATION_EXPIRED");
		assertThat(types(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", cover))).containsOnlyOnce("SLOT_OPENED");
	}

	@Test
	@DisplayName("TC-SCRUM-215-05 two copies find at the same moment that nobody accepted a cover: the supervisor is alerted once")
	void oneAlert() throws Exception {
		DriverCover late = aDriverCantCome();

		try (TwoCopies copies = TwoCopies.stoppedBy(jdbc, NOTIFICATIONS)) {
			jdbc.update("UPDATE cover_request SET opened_at = opened_at - interval '31 minutes' WHERE id = ?", late.coverId());
			copies.run(covers::checkDeadlines);
		}

		// The job of this context runs every half second too: when it is the one with the lock, the two above leave at once
		await().atMost(Duration.ofSeconds(10)).untilAsserted(
				() -> assertThat(coverOf(late.slot())).containsEntry("escalation", "NO_ACCEPTANCE"));
		assertThat(types(notified(MockTokens.SUPERVISOR_ID, "SUPERVISOR", late.coverId())))
				.containsOnlyOnce("COVER_ESCALATED");
	}

	@Test
	@DisplayName("TC-SCRUM-215-06 two copies find at the same moment a shift a member got in a swap: the cover near it is checked again once")
	void oneNewCheck() throws Exception {
		DriverCover cover = aDriverCantCome();
		UUID before = cover.offers().get(cover.free());
		Instant start = SATURDAY.atTime(8, 0).atZone(LISBON).toInstant();
		Instant end = start.plus(Duration.ofHours(8));
		UUID swapped = holds(shift(SlotRole.DRIVER, start, end), member("Swapped Driver", "DRIVER"), start, end);

		try (TwoCopies copies = TwoCopies.stoppedBy(jdbc,
				"SELECT id FROM cover_offer WHERE id = '" + before + "' FOR UPDATE")) {
			jdbc.update("UPDATE assignment SET member_id = ?, changed_at = ? WHERE id = ?", cover.free(),
					Timestamp.from(Instant.now()), swapped);
			copies.run(covers::checkAfterSwaps);
		}

		assertThat(offersOf(cover.coverId())).containsKey(cover.free()).doesNotContainEntry(cover.free(), before);
		assertThat(jdbc.queryForObject("SELECT count(*) FROM outbox_event WHERE routing_key = 'avaliacao.pedida' "
				+ "AND payload LIKE ?", Integer.class, "%" + cover.free() + "%"))
				.as("the first check and the new one").isEqualTo(2);
	}

	private Slot heldFrom(Instant start, UUID member) {
		Slot slot = shift(SlotRole.CREW_MEMBER, start, start.plus(Duration.ofHours(12)));
		holds(slot, member, start, start.plus(Duration.ofHours(12)));
		return slot;
	}
}
