package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.IsoFields;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.auth.SignedInMember;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

@Service
class ShiftConfirmationService {

	private static final Logger log = LoggerFactory.getLogger(ShiftConfirmationService.class);
	private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

	private final SlotRepository slots;
	private final AssignmentRepository assignments;
	private final Notifications notifications;
	private final Clock clock;
	private final long advanceHours;
	private final CoverRequestService covers;
	private final long answerDeadlineHours;

	ShiftConfirmationService(
			SlotRepository slots,
			AssignmentRepository assignments,
			Notifications notifications,
			Clock clock,
			@Value("${escala.shift-confirmation.advance-hours:24}") long advanceHours,
			CoverRequestService covers,
			@Value("${escala.shift-confirmation.answer-deadline-hours:4}") long answerDeadlineHours) {
		this.slots = slots;
		this.assignments = assignments;
		this.notifications = notifications;
		this.clock = clock;
		this.advanceHours = advanceHours;
		this.covers = covers;
		this.answerDeadlineHours = answerDeadlineHours;
	}

	/** The reminders are sent by one copy of the API at a time, or the member is asked twice (SCRUM-215). */
	@Scheduled(fixedDelayString = "${escala.shift-confirmation.poll-ms:60000}")
	@Transactional
	public void dispatchDuePromptsInOneCopy() {
		if (slots.tryLock("shift-confirmation-prompts")) {
			dispatchDuePrompts();
		}
	}

	@Scheduled(fixedDelayString = "${escala.shift-confirmation.poll-ms:60000}")
	@Transactional
	public void expireUnansweredInOneCopy() {
		if (slots.tryLock("shift-confirmation-deadline")) {
			expireUnanswered();
		}
	}

	List<PresencePrompt> dispatchDuePrompts() {
		Instant now = clock.instant();
		List<PresencePrompt> dispatched = new ArrayList<>();
		for (Slot slot : startingWithin(now, advanceHours)) {
			if (slot.shouldPromptConfirmation(now, advanceHours)) {
				slot.markConfirmationPromptSent(now);
				slots.save(slot);
				String prompt = slot.confirmationPromptText(now, LISBON);
				notifyHolder(slot);
				log.info("Shift confirmation prompt sent slotId={} assignmentId={} advanceHours={} prompt=\"{}\"",
						slot.getId(), slot.getAssignmentId(), advanceHours, prompt);
				dispatched.add(new PresencePrompt(slot.getId(), slot.getAssignmentId(), slot.getShiftStartsAt(), prompt));
			}
		}
		return dispatched;
	}

	/**
	 * SCRUM-71 AC2: a member who has not answered by the deadline (4 h before the shift by default) loses the slot. It
	 * is opened as for "I can't come", with a cover request and the supervisor told, and the member is told too.
	 */
	List<UUID> expireUnanswered() {
		Instant now = clock.instant();
		List<UUID> opened = new ArrayList<>();
		for (Slot slot : startingWithin(now, answerDeadlineHours)) {
			if (!slot.answerDeadlinePassed(now, answerDeadlineHours)) {
				continue;
			}
			Piquete piquete = slot.getPiquete();
			List<Assignment> held = assignments.findBySlotIdAndStatus(slot.getId(), Assignment.Status.CONFIRMED);
			slot.markNoAnswer();
			slots.save(slot);
			covers.open(slot.getId(), CoverRequest.Reason.NO_ANSWER, now);
			held.stream().findFirst().ifPresent(each -> notifications.shiftConfirmationExpired(each.getMemberId(),
					weekOf(piquete), piquete.getId(), slot.getId(), slot.getShiftStartsAt(), piquete.getEndsAt()));
			log.info("Slot opened, no answer by the deadline slotId={} deadlineHours={}", slot.getId(), answerDeadlineHours);
			opened.add(slot.getId());
		}
		return opened;
	}

	// Only the slots whose shift starts within the next hours: no reminder applies to the others (SCRUM-172 AC3)
	private List<Slot> startingWithin(Instant now, long hours) {
		return slots.findByShiftStartsAtAfterAndShiftStartsAtLessThanEqual(now, now.plus(Duration.ofHours(hours)));
	}

	private static String weekOf(Piquete piquete) {
		return "%d-W%02d".formatted(piquete.getDutyDate().get(IsoFields.WEEK_BASED_YEAR),
				piquete.getDutyDate().get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
	}

	// The member holding the slot is asked, in their notifications, to say whether they come
	private void notifyHolder(Slot slot) {
		Piquete piquete = slot.getPiquete();
		String week = weekOf(piquete);
		assignments.findBySlotIdAndStatus(slot.getId(), Assignment.Status.CONFIRMED).stream().findFirst()
				.ifPresent(held -> notifications.shiftConfirmation(held.getMemberId(), week, piquete.getId(),
						slot.getId(), slot.getShiftStartsAt(), piquete.getEndsAt()));
	}

	@Transactional
	PresenceResponse respond(UUID slotId, PresenceRequest request, SignedInMember caller) {
		if (request == null || request.decision() == null) {
			throw new InvalidRequestException(List.of(new InvalidField("decision", "required")));
		}
		Slot slot = slots.findById(slotId)
				.orElseThrow(() -> new NoSuchElementException("Slot not found: " + slotId));
		// SCRUM-172: only the member holding the slot, or a supervisor for them, answers; nothing changes otherwise
		boolean holder = assignments.findBySlotIdAndStatus(slotId, Assignment.Status.CONFIRMED).stream()
				.anyMatch(held -> held.getMemberId().equals(caller.memberId()));
		if (!holder && caller.role() != AccessRole.SUPERVISOR) {
			throw new AccessDeniedException("Not the holder of slot " + slotId);
		}
		boolean freed = slot.recordPresence(request.decision());
		slots.save(slot);
		if (freed) {
			log.info("Slot freed due to CANNOT_COME slotId={} assignmentId={}", slot.getId(), slot.getAssignmentId());
			// SCRUM-71 AC1: the slot is open, a cover request is made and the supervisor is told (SCRUM-72)
			covers.open(slot.getId(), CoverRequest.Reason.CANNOT_COME, clock.instant());
		}
		return new PresenceResponse(slot.getId(), slot.getPresenceStatus(), slot.getStatus(), freed);
	}
}