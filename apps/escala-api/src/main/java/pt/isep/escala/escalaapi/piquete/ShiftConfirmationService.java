package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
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
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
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

	ShiftConfirmationService(
			SlotRepository slots,
			AssignmentRepository assignments,
			Notifications notifications,
			Clock clock,
			@Value("${escala.shift-confirmation.advance-hours:24}") long advanceHours,
			CoverRequestService covers) {
		this.slots = slots;
		this.assignments = assignments;
		this.notifications = notifications;
		this.clock = clock;
		this.advanceHours = advanceHours;
		this.covers = covers;
	}

	@Scheduled(fixedDelayString = "${escala.shift-confirmation.poll-ms:60000}")
	@Transactional
	public List<PresencePrompt> dispatchDuePrompts() {
		Instant now = clock.instant();
		List<PresencePrompt> dispatched = new ArrayList<>();
		for (Slot slot : slots.findAll()) {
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

	// The member holding the slot is asked, in their notifications, to say whether they come
	private void notifyHolder(Slot slot) {
		Piquete piquete = slot.getPiquete();
		String week = "%d-W%02d".formatted(piquete.getDutyDate().get(IsoFields.WEEK_BASED_YEAR),
				piquete.getDutyDate().get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		assignments.findBySlotIdAndStatus(slot.getId(), Assignment.Status.CONFIRMED).stream().findFirst()
				.ifPresent(held -> notifications.shiftConfirmation(held.getMemberId(), week, piquete.getId(),
						slot.getId(), slot.getShiftStartsAt(), piquete.getEndsAt()));
	}

	@Transactional
	PresenceResponse respond(UUID slotId, PresenceRequest request) {
		if (request == null || request.decision() == null) {
			throw new InvalidRequestException(List.of(new InvalidField("decision", "required")));
		}
		Slot slot = slots.findById(slotId)
				.orElseThrow(() -> new NoSuchElementException("Slot not found: " + slotId));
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