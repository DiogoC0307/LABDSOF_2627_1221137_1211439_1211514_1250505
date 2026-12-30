package pt.isep.escala.escalaapi.notification;

import java.time.Clock;
import java.time.Instant;
import java.util.Collections;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The members notifications
 */
@Service
public class Notifications {
	/** The reason of a SWAP_REJECTED that no supervisor decided: a published week changed one of the shifts (SCRUM-206). */
	private static final String SHIFT_CHANGED = "SHIFT_CHANGED";

	/** What NotificationRepository.findWaitingForAnswer looks at. */
	private static final Set<NotificationType> ASKING = EnumSet.of(NotificationType.COVER_REQUESTED,
			NotificationType.SWAP_REQUESTED, NotificationType.SWAP_APPROVAL_REQUESTED,
			NotificationType.COVER_APPROVAL_REQUESTED);

	private final NotificationRepository repository;
	private final Clock clock;

	Notifications(NotificationRepository repository, Clock clock) {
		this.repository = repository;
		this.clock = clock;
	}

	// Weekly schedule publication notification, with the number of shifts the member has that week.
	public void weeklySchedulePublished(UUID memberId, String week, int shiftCount) {
		save(new Notification(memberId, NotificationType.WEEKLY_SCHEDULE_PUBLISHED, week, null, null, null, null, null,
				shiftCount, clock.instant()));
	}

	// Notification of a shift that the member was assigned to
	public void shift(UUID memberId, NotificationType type, String week, UUID piqueteId, Instant startsAt,
			Instant endsAt) {
		save(new Notification(memberId, type, week, piqueteId, startsAt, endsAt, null, null, null, clock.instant()));
	}

	// Changes to the times of a shift that the member was assigned to
	@SuppressWarnings("java:S107") // The member, the shift and its times before and after
	public void timesChanged(UUID memberId, String week, UUID piqueteId, Instant previousStartsAt,
			Instant previousEndsAt, Instant startsAt, Instant endsAt) {
		save(new Notification(memberId, NotificationType.SHIFT_TIMES_CHANGED, week, piqueteId, startsAt, endsAt,
				previousStartsAt, previousEndsAt, null, clock.instant()));
	}

	/**
	 * A notification about a cover request (SCRUM-72): the slot's shift and function, and, when the supervisor is
	 * alerted, why nobody covers it.
	 */
	@SuppressWarnings("java:S107") // The member, the request, its shift and function, and the reason
	public void cover(UUID memberId, NotificationType type, String week, UUID piqueteId, Instant startsAt,
			Instant endsAt, UUID coverRequestId, String role, String reason) {
		save(new Notification(memberId, type, week, piqueteId, startsAt, endsAt, null, null, null, clock.instant())
				.aboutCover(coverRequestId, role, reason));
	}

	/** Asks the member to confirm they come to the shift of the slot (SCRUM-70, RF42). */
	public void shiftConfirmation(UUID memberId, String week, UUID piqueteId, UUID slotId, Instant startsAt,
			Instant endsAt) {
		save(new Notification(memberId, NotificationType.SHIFT_CONFIRMATION_REQUESTED, week, piqueteId, startsAt, endsAt,
				null, null, null, clock.instant()).aboutSlot(slotId));
	}

	/** Tells the member who did not answer before the deadline that the slot was opened (SCRUM-71 AC2). */
	public void shiftConfirmationExpired(UUID memberId, String week, UUID piqueteId, UUID slotId, Instant startsAt,
			Instant endsAt) {
		save(new Notification(memberId, NotificationType.SHIFT_CONFIRMATION_EXPIRED, week, piqueteId, startsAt, endsAt,
				null, null, null, clock.instant()).aboutSlot(slotId));
	}

	/**
	 * A swap (SCRUM-68). startsAt is the shift of the member who asked; previousStartsAt is the colleague's shift, so
	 * the notification carries both. {@code role} and {@code counterpartRole} are those shifts' functions.
	 */
	@SuppressWarnings("java:S107") // The member, both shifts, the request and both functions
	public void swapRequested(UUID colleagueId, String week, UUID piqueteId, Instant requesterStartsAt,
			Instant requesterEndsAt, Instant colleagueStartsAt, Instant colleagueEndsAt, UUID swapRequestId,
			String requesterRole, String colleagueRole) {
		save(swap(colleagueId, NotificationType.SWAP_REQUESTED, week, piqueteId, requesterStartsAt, requesterEndsAt,
				colleagueStartsAt, colleagueEndsAt, swapRequestId, requesterRole, colleagueRole));
	}

	/** The colleague declined: the member who asked is told, with both shifts (SCRUM-68 AC2). */
	@SuppressWarnings("java:S107") // The member, both shifts, the request and both functions
	public void swapDeclined(UUID requesterId, String week, UUID piqueteId, Instant requesterStartsAt,
			Instant requesterEndsAt, Instant colleagueStartsAt, Instant colleagueEndsAt, UUID swapRequestId,
			String requesterRole, String colleagueRole) {
		save(swap(requesterId, NotificationType.SWAP_DECLINED, week, piqueteId, requesterStartsAt, requesterEndsAt,
				colleagueStartsAt, colleagueEndsAt, swapRequestId, requesterRole, colleagueRole));
	}

	/** Whether the member who asked was already told that the rules refused the swap (SCRUM-219). */
	public boolean swapRefusalTold(UUID requesterId, UUID swapRequestId) {
		return repository.existsByMemberIdAndSwapRequestIdAndTypeAndNoteIsNotNull(requesterId, swapRequestId,
				NotificationType.SWAP_DECLINED);
	}

	/** The swap was applied (SCRUM-69): both shifts, for a member or the supervisor. */
	@SuppressWarnings("java:S107")
	public void swapApplied(UUID memberId, String week, UUID piqueteId, Instant requesterStartsAt,
			Instant requesterEndsAt, Instant colleagueStartsAt, Instant colleagueEndsAt, UUID swapRequestId,
			String requesterRole, String colleagueRole) {
		save(swap(memberId, NotificationType.SWAP_APPLIED, week, piqueteId, requesterStartsAt, requesterEndsAt,
				colleagueStartsAt, colleagueEndsAt, swapRequestId, requesterRole, colleagueRole));
	}

	/**
	 * A swap waiting for the supervisor, or rejected by them (SCRUM-74), or that the rules refused (SCRUM-219): both
	 * shifts as on the other swap notifications, and in {@code note} the rejection's reason, or that it can't be done.
	 */
	@SuppressWarnings("java:S107")
	public void swapDecision(UUID memberId, NotificationType type, String week, UUID piqueteId,
			Instant requesterStartsAt, Instant requesterEndsAt, Instant colleagueStartsAt, Instant colleagueEndsAt,
			UUID swapRequestId, String requesterRole, String colleagueRole, String note) {
		save(swap(memberId, type, week, piqueteId, requesterStartsAt, requesterEndsAt, colleagueStartsAt,
				colleagueEndsAt, swapRequestId, requesterRole, colleagueRole).withNote(note));
	}

	/**
	 * A cover waiting for the supervisor, approved or rejected by them (SCRUM-74), or given by them (SCRUM-86), with the
	 * reason of a rejection or of a direct assignment.
	 */
	@SuppressWarnings("java:S107")
	public void coverDecision(UUID memberId, NotificationType type, String week, UUID piqueteId, Instant startsAt,
			Instant endsAt, UUID coverRequestId, String role, String note) {
		save(new Notification(memberId, type, week, piqueteId, startsAt, endsAt, null, null, null, clock.instant())
				.aboutCover(coverRequestId, role, null).withNote(note));
	}

	/**
	 * A member covered much more than the corps' average this month (SCRUM-83): to a supervisor, with the member's
	 * covers in shiftCount and the warning in note. Only that member is named, with no ranking nor list of others.
	 */
	public void coverOverload(UUID supervisorId, String week, CoverOverload overload) {
		save(new Notification(supervisorId, NotificationType.COVER_OVERLOAD, week, null, null, null, null, null,
				(int) overload.covers(), clock.instant()).withNote(overload.stored()));
	}

	/** Extra hours to decide, or decided (SCRUM-84): the extra time, and the reason of a rejection. */
	public void extraHours(UUID memberId, NotificationType type, String week, Instant startsAt, Instant endsAt,
			UUID extraHoursId, String note) {
		save(new Notification(memberId, type, week, null, startsAt, endsAt, null, null, null, clock.instant())
				.aboutExtraHours(extraHoursId).withNote(note));
	}

	@SuppressWarnings("java:S107")
	private Notification swap(UUID memberId, NotificationType type, String week, UUID piqueteId, Instant startsAt,
			Instant endsAt, Instant colleagueStartsAt, Instant colleagueEndsAt, UUID swapRequestId, String role,
			String counterpartRole) {
		return new Notification(memberId, type, week, piqueteId, startsAt, endsAt, colleagueStartsAt, colleagueEndsAt,
				null, clock.instant()).aboutSwap(swapRequestId, role, counterpartRole);
	}

	/**
	 * The member's notifications. A shift confirmation carries the member's own answer, so the bell does not ask again.
	 * It is left out when there is nothing to answer and that answer is not known (SCRUM-218). A swap that ended because
	 * a shift changed says so in its reason, read from the swap (SCRUM-206).
	 * Each one says whether it still needs their answer; the ones they cleared are left out (SCRUM-228).
	 */
	@Transactional(readOnly = true)
	List<NotificationResponse> mine(UUID memberId) {
		List<Notification> found = repository.findTop50ByMemberIdAndClearedAtIsNullOrderByCreatedAtDesc(memberId);
		Map<UUID, Confirmation> confirmations = confirmations(memberId, found.stream()
				.filter(Notifications::isConfirmation)
				.toList());
		Instant now = clock.instant();
		Set<UUID> endedByShiftChange = endedByShiftChange(found);
		Set<UUID> waiting = found.stream().map(Notification::getType).anyMatch(ASKING::contains)
				? repository.findWaitingForAnswer(memberId, now)
				: Set.of();
		return found.stream()
				.filter(notification -> !isConfirmation(notification) || confirmations.containsKey(notification.getId()))
				.map(notification -> toResponse(notification, confirmations.get(notification.getId()),
						waiting.contains(notification.getId())
								|| isStillAsked(notification, confirmations.get(notification.getId()), now),
						isSwapRejected(notification) && endedByShiftChange.contains(notification.getSwapRequestId())
								? SHIFT_CHANGED
								: notification.getReason()))
				.toList();
	}

	/**
	 * The member's notifications that still need their answer, so they can't be cleared (SCRUM-228). A confirmation left
	 * out of the list is one of them: it is asked again if they come back to the shift.
	 */
	Set<UUID> needingAnswer(UUID memberId, Instant now) {
		Set<UUID> needing = new HashSet<>(repository.findWaitingForAnswer(memberId, now));
		List<Notification> asked = repository.findConfirmationsAsked(memberId, now);
		Map<UUID, Confirmation> confirmations = confirmations(memberId, asked);
		asked.stream()
				.filter(notification -> isStillAsked(notification, confirmations.get(notification.getId()), now))
				.map(Notification::getId)
				.forEach(needing::add);
		return needing;
	}

	// Whether they come can be answered until the shift ends, as on its card (SCRUM-184)
	private static boolean isStillAsked(Notification notification, Confirmation confirmation, Instant now) {
		return isConfirmation(notification) && (confirmation == null || confirmation.answer() == null)
				&& (notification.getEndsAt() == null || now.isBefore(notification.getEndsAt()));
	}

	private static boolean isSwapRejected(Notification notification) {
		return notification.getType() == NotificationType.SWAP_REJECTED;
	}

	private Set<UUID> endedByShiftChange(List<Notification> found) {
		Set<UUID> rejected = idsOf(found.stream().filter(Notifications::isSwapRejected).toList(),
				Notification::getSwapRequestId);
		return rejected.isEmpty() ? Collections.emptySet() : repository.findSwapsEndedByShiftChange(rejected);
	}

	/** The slot a confirmation is about and the member's answer: COMING, CANNOT_COME or NO_ANSWER, null while asked. */
	private record Confirmation(UUID slotId, String answer) {
	}

	private static boolean isConfirmation(Notification notification) {
		return notification.getType() == NotificationType.SHIFT_CONFIRMATION_REQUESTED;
	}

	/**
	 * What each confirmation says now, by notification. The slot keeps one answer, of whoever holds it now, so the
	 * member's own comes first from the cover request opened when they left. Otherwise it is on the slot they hold on
	 * that shift. None is given for a member who is no longer on the shift.
	 */
	private Map<UUID, Confirmation> confirmations(UUID memberId, List<Notification> asked) {
		if (asked.isEmpty()) {
			return Map.of();
		}
		List<Object[]> left = repository.findSlotsLeft(memberId, idsOf(asked, Notification::getSlotId));
		Map<UUID, Confirmation> held = new HashMap<>();
		for (Object[] row : repository.findSlotsHeld(memberId, idsOf(asked, Notification::getPiqueteId))) {
			String presence = presenceName(row[2]);
			held.put((UUID) row[0], new Confirmation((UUID) row[1], "UNCONFIRMED".equals(presence) ? null : presence));
		}
		Map<UUID, Confirmation> confirmations = new HashMap<>();
		for (Notification each : asked) {
			// Left after this question: the same member may come back to the slot and be asked again
			Confirmation now = left.stream()
					.filter(row -> row[0].equals(each.getSlotId()) && !((Instant) row[1]).isBefore(each.getCreatedAt()))
					.findFirst()
					.map(row -> new Confirmation(each.getSlotId(), presenceName(row[2])))
					.orElseGet(() -> onSlotHeld(each, held.get(each.getPiqueteId())));
			if (now != null) {
				confirmations.put(each.getId(), now);
			}
		}
		return confirmations;
	}

	// A later publication may move the member to another slot of the shift. They are asked for that one, but an answer
	// already on it may be of whoever held it before.
	private static Confirmation onSlotHeld(Notification asked, Confirmation held) {
		boolean known = held != null && (held.answer() == null || held.slotId().equals(asked.getSlotId()));
		return known ? held : null;
	}

	private static Set<UUID> idsOf(List<Notification> notifications, Function<Notification, UUID> id) {
		return notifications.stream().map(id).filter(Objects::nonNull).collect(Collectors.toSet());
	}

	private static String presenceName(Object status) {
		if (status instanceof Enum<?> enumerated) {
			return enumerated.name();
		}
		return status == null ? null : status.toString();
	}

	// Marks member notifications as read
	@Transactional
	void markAllRead(UUID memberId) {
		repository.markAllRead(memberId, clock.instant());
	}

	// Marks one of the member's own notifications as read; false when the member has no notification with that id
	@Transactional
	boolean markRead(UUID memberId, UUID id) {
		if (!repository.existsByIdAndMemberId(id, memberId)) {
			return false;
		}
		repository.markRead(id, memberId, clock.instant());
		return true;
	}

	// Saves a notification to the database
	private void save(Notification notification) {
		repository.save(notification);
	}

	// Converts a notification to a response object. confirmation is null unless it is a shift confirmation.
	private static NotificationResponse toResponse(Notification notification, Confirmation confirmation,
			boolean needsAnswer, String reason) {
		UUID slotId = confirmation == null ? notification.getSlotId() : confirmation.slotId();
		String answered = confirmation == null ? null : confirmation.answer();
		CoverOverload overload = notification.getType() == NotificationType.COVER_OVERLOAD
				? CoverOverload.read(notification.getNote())
				: null;
		return new NotificationResponse(notification.getId(), notification.getType(), notification.getWeek(),
				notification.getPiqueteId(), notification.getStartsAt(), notification.getEndsAt(),
				notification.getPreviousStartsAt(), notification.getPreviousEndsAt(), notification.getShiftCount(),
				notification.getCoverRequestId(), notification.getRole(), reason,
				slotId, answered, notification.getSwapRequestId(), notification.getCounterpartRole(),
				notification.getExtraHoursId(),
				overload == null ? notification.getNote() : overload.sentence(), overload, notification.getCreatedAt(),
				notification.getReadAt() != null, needsAnswer);
	}
}
