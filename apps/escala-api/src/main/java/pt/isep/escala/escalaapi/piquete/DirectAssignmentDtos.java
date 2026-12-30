package pt.isep.escala.escalaapi.piquete;

import java.util.List;
import java.util.UUID;

/** The members who could be assigned directly to a slot nobody covered, each with their check (SCRUM-86). */
record DirectChecksResponse(CandidateCheckResponse.Status status, List<DirectCandidate> candidates) {
}

/** A member and their check. checkId goes back with the assignment, which is refused once the check is out of date. */
record DirectCandidate(UUID memberId, String memberName, UUID checkId, DirectCheck.Result result, List<String> rules) {
}

/** overrideConfirmed is needed only for a member who is OVERRIDABLE; the reason always is. */
record DirectAssignmentRequest(UUID memberId, UUID checkId, Boolean overrideConfirmed, String reason) {
}
