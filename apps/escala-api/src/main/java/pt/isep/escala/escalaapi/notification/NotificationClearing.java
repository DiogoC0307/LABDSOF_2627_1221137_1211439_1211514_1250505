package pt.isep.escala.escalaapi.notification;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The member clears their own notifications from the list, one or all, and can take it back (SCRUM-228). The row is only
 * marked, never deleted: it proves that they were told. The moment of the clear names what "Undo" brings back.
 */
@Service
class NotificationClearing {

	/** The notification still needs the member's answer, so it stays (AC3). */
	static final class NeedsAnswer extends RuntimeException {

		NeedsAnswer() {
			super("This notification needs your answer first.", null, false, false);
		}
	}

	private final NotificationRepository repository;
	private final Notifications notifications;
	private final Clock clock;

	NotificationClearing(NotificationRepository repository, Notifications notifications, Clock clock) {
		this.repository = repository;
		this.notifications = notifications;
		this.clock = clock;
	}

	/**
	 * Clears one; empty when the member has no notification with that id. One already cleared takes the new moment, so
	 * undoing this clear never brings back the others that left with it before.
	 */
	@Transactional
	Optional<Instant> clear(UUID memberId, UUID id) {
		if (!repository.existsByIdAndMemberId(id, memberId)) {
			return Optional.empty();
		}
		Instant now = now();
		if (notifications.needingAnswer(memberId, now).contains(id)) {
			throw new NeedsAnswer();
		}
		repository.clear(memberId, id, now);
		return Optional.of(now);
	}

	/**
	 * Clears all that the member has seen: up to the newest one on their list, the older ones that the list does not show
	 * included. Those that need an answer stay, and so does what arrived after that one (AC4).
	 */
	@Transactional
	Instant clearAll(UUID memberId, Instant upTo) {
		Instant now = now();
		repository.clearAll(memberId, upTo, notifications.needingAnswer(memberId, now), now);
		return now;
	}

	/** Brings back what the member cleared at that moment, as it was: in the same place, and unread if it was unread. */
	@Transactional
	void undo(UUID memberId, Instant clearedAt) {
		repository.undoClear(memberId, clearedAt);
	}

	// As the database keeps it, so that the moment answered finds the same rows
	private Instant now() {
		return clock.instant().truncatedTo(ChronoUnit.MICROS);
	}
}
