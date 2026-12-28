package pt.isep.escala.escalaapi.extrahours;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Extra time as the member registers it: {@code slotId} for an extension, {@code startsAt} for a call-out. */
record ExtraHoursRegistration(ExtraHoursRequest.Kind kind, UUID slotId, Instant startsAt, Instant endsAt,
		String reason) {
}

record ExtraHoursEnd(Instant endsAt) {
}

record ExtraHoursContest(String comment) {
}

/** {@code version}: the one the supervisor read, so a decision never counts for something that changed since. */
record ExtraHoursApproval(Long version) {
}

record ExtraHoursRejection(Long version, String reason) {
}

/** A request as its member reads it. {@code shiftStartsAt}: the start of the shift an extension follows. */
record ExtraHoursResponse(UUID id, ExtraHoursRequest.Kind kind, ExtraHoursRequest.Status status, Instant shiftStartsAt,
		Instant startsAt, Instant endsAt, String reason, String rejectionReason, String contestComment,
		String finalRejectionReason, Instant decidedAt) {

	static ExtraHoursResponse of(ExtraHoursRequest request) {
		return new ExtraHoursResponse(request.getId(), request.getKind(), request.getStatus(), request.getShiftStartsAt(),
				request.getStartsAt(), request.getEndsAt(), request.getReason(), request.getRejectionReason(),
				request.getContestComment(), request.getFinalRejectionReason(), request.getLastDecisionAt());
	}
}

/**
 * The member's extra hours in one week of a request: {@code approvedMinutes} are the ones already approved, this request
 * left out, {@code requestMinutes} the part of this request in that week, and {@code limitHours} the corps' limit.
 */
record WeekExtraHours(String week, long approvedMinutes, long requestMinutes, int limitHours, boolean overLimit) {
}

/** A request as a supervisor reads it, with the member's name (never a contact) and the weeks it falls in. */
record ExtraHoursReview(String memberName, long version, ExtraHoursResponse request, List<WeekExtraHours> weeks) {
}

record ExtraHoursReviews(List<ExtraHoursReview> toDecide, List<ExtraHoursReview> decided) {
}
