package pt.isep.escala.escalaapi.piquete;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import pt.isep.escala.escalaapi.member.LicenceClass;

/**
 * The week the supervisor publishes, with every shift of the week on a day that has not passed.
 * 
 * A shift of the week left out is deleted. 
 * Shifts on days that have passed are never changed nor deleted.
 *
 * seen is who the supervisor last saw on each published shift, also on those they deleted, so nobody who accepted a
 * cover or a swap meanwhile is taken off without the supervisor knowing (SCRUM-202). Null from a page or a draft from
 * before it.
 */
record PublicationRequest(String week, List<PublishedShift> shifts,
		@JsonInclude(JsonInclude.Include.NON_NULL) List<SeenShift> seen) {
}

// Who the supervisor last saw on a published shift
record SeenShift(UUID shiftId, List<AssignedMember> assigned) {
}

// A shift with the members assigned to it
record PublishedShift(
		String key,
		UUID id,
		LocalDate dutyDate,
		ShiftPeriod period,
		OffsetDateTime startsAt,
		OffsetDateTime endsAt,
		List<CrewNeed> crew,
		List<AssignedMember> assigned,
		@JsonInclude(JsonInclude.Include.NON_NULL) LicenceClass driverLicenceClass) {

	PublishedShift(String key, UUID id, LocalDate dutyDate, ShiftPeriod period, OffsetDateTime startsAt,
			OffsetDateTime endsAt, List<CrewNeed> crew, List<AssignedMember> assigned) {
		this(key, id, dutyDate, period, startsAt, endsAt, crew, assigned, null);
	}

	PiqueteRequest asPiqueteRequest() {
		return new PiqueteRequest(dutyDate, period, startsAt, endsAt, crew, driverLicenceClass);
	}
}

/**
 * An assigned member to a specific role on a shift
 */
record AssignedMember(SlotRole role, UUID memberId, @JsonInclude(JsonInclude.Include.NON_NULL) Boolean requiresTas) {

	AssignedMember(SlotRole role, UUID memberId) {
		this(role, memberId, null);
	}

	SlotGroup group() {
		return SlotGroup.of(role, requiresTas);
	}
}

record PublicationResponse(UUID id, String week, WeekPublication.Status status, List<PublicationConflict> conflicts) {
}

// Conflict/Why a shift cannot be published. engineVersion is the version of the rules that refused the member (SCRUM-80).
// On a shift that changed since the supervisor saw it, onShift is who is on it now (SCRUM-202)
record PublicationConflict(
		PublicationConflict.Type type, String shiftKey, UUID shiftId, LocalDate dutyDate, UUID memberId,
		SlotRole role, List<String> rules, String engineVersion,
		@JsonInclude(JsonInclude.Include.NON_NULL) List<MemberNow> onShift) {

	enum Type {
		SHIFT_CHANGED,
		EMPTY_SHIFT,
		INELIGIBLE,
		NOT_CHECKED
	}
}


// Who is on a shift now, by name, so the supervisor reads it at once
record MemberNow(SlotRole role, UUID memberId, String memberName,
		@JsonInclude(JsonInclude.Include.NON_NULL) Boolean requiresTas) {
}

// Weekly schedule draft, as it was last saved
record ScheduleDraftResponse(String week, List<PublishedShift> shifts,
		@JsonInclude(JsonInclude.Include.NON_NULL) List<SeenShift> seen, Instant updatedAt) {
}
