package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** The shifts a member holds (CONFIRMED assignments), for the extra hours they register (SCRUM-84). */
@Component
public class ConfirmedShifts {

	/** A shift as the member holds it. */
	public record HeldShift(UUID assignmentId, Instant startsAt, Instant endsAt) {
	}

	private final AssignmentRepository assignments;

	ConfirmedShifts(AssignmentRepository assignments) {
		this.assignments = assignments;
	}

	/** The member's shift on this slot; empty when someone else holds the slot, or nobody. */
	public Optional<HeldShift> onSlot(UUID slotId, UUID memberId) {
		return assignments.findBySlotIdAndStatus(slotId, Assignment.Status.CONFIRMED).stream()
				.filter(assignment -> assignment.getMemberId().equals(memberId))
				.map(assignment -> new HeldShift(assignment.getId(), assignment.getStartsAt(), assignment.getEndsAt()))
				.findFirst();
	}

	/** Does the member hold a shift at some point between the two instants? One that only touches them does not count. */
	public boolean overlap(UUID memberId, Instant from, Instant to) {
		return !assignments.findByMemberIdAndStatusAndStartsAtBeforeAndEndsAtAfter(memberId,
				Assignment.Status.CONFIRMED, to, from).isEmpty();
	}
}
