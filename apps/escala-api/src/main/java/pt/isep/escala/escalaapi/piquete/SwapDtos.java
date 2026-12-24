package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.UUID;

/** The two published slots a member wants to swap (SCRUM-68). */
record SwapAsk(UUID requesterSlotId, UUID colleagueSlotId) {
}

/**
 * A swap request as the member who asked, or the colleague, reads it. Names are the roster names already shown on the
 * published week. Contacts are never included.
 */
record SwapResponse(
		UUID id,
		SwapRequest.Status status,
		UUID requesterId,
		UUID colleagueId,
		String requesterName,
		String colleagueName,
		SlotRole requesterRole,
		Instant requesterStartsAt,
		Instant requesterEndsAt,
		SlotRole colleagueRole,
		Instant colleagueStartsAt,
		Instant colleagueEndsAt,
		UUID requesterSlotId,
		UUID colleagueSlotId,
		String week,
		// Why this swap can't be done, after the colleague accepted (SCRUM-187); null unless refused. The reader's own
		// reason, or only that the colleague can't
		String refusal,
		// The worker could not check one of them, and nothing refuses the swap: the colleague can accept again
		boolean checkFailed,
		// Why the supervisor rejected it (SCRUM-74 AC2); null unless REJECTED
		String rejectionReason) {
}

/**
 * The supervisor's reason for rejecting a swap or a cover (SCRUM-74 AC2), required, and for a cover the member whose
 * acceptance is rejected, optional.
 */
record Rejection(String reason, UUID memberId) {
}

/** A colleague's published shift the caller may ask to swap, after the function check. */
record SwapOption(
		UUID slotId,
		UUID memberId,
		String memberName,
		SlotRole role,
		Instant startsAt,
		Instant endsAt) {
}
