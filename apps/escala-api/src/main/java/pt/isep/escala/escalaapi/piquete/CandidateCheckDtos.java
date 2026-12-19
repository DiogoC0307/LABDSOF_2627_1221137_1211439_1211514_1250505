package pt.isep.escala.escalaapi.piquete;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import pt.isep.escala.escalaapi.member.LicenceClass;

/**
 * Who can take a role on a shift the supervisor is building with requiresTas on one of its slots that require TAS, and
 * licenceClass when its Driver role needs a driving licence of that class (SCRUM-161)
 */
record CandidateCheckRequest(OffsetDateTime startsAt, OffsetDateTime endsAt, SlotRole role,
		List<OtherShift> otherShifts, Boolean requiresTas, LicenceClass licenceClass) {

	CandidateCheckRequest(OffsetDateTime startsAt, OffsetDateTime endsAt, SlotRole role, List<OtherShift> otherShifts) {
		this(startsAt, endsAt, role, otherShifts, null, null);
	}

	CandidateCheckRequest(OffsetDateTime startsAt, OffsetDateTime endsAt, SlotRole role, List<OtherShift> otherShifts,
			Boolean requiresTas) {
		this(startsAt, endsAt, role, otherShifts, requiresTas, null);
	}

	SlotRequirements requirements() {
		return SlotRequirements.of(SlotGroup.of(role, requiresTas), licenceClass);
	}
}

// A member on another shift of the week, in the supervisor's draft.
record OtherShift(UUID memberId, OffsetDateTime startsAt, OffsetDateTime endsAt) {
}

record CandidateCheckResponse(UUID id, CandidateCheckResponse.Status status, List<CandidateResult> candidates) {

	enum Status {
		CHECKING, // While the member is still being checked
		DONE // When the member has been checked
	}
}

record CandidateResult(UUID memberId, CandidateResult.Result result, List<String> rules) {

	enum Result {
		PENDING,
		ELIGIBLE,
		INELIGIBLE,
		NOT_CHECKED
	}
}
