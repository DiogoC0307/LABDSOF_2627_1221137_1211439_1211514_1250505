package pt.isep.escala.escalaapi.piquete;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import pt.isep.escala.escalaapi.member.LicenceClass;

record CreatePiqueteRequest(LocalDate dutyDate, LocalTime startTime) {

	CreatePiqueteRequest(LocalDate dutyDate) {
		this(dutyDate, null);
	}
}

/**
 * A shift's day, period, times and crew, with the licence class its Driver role needs (SCRUM-161; null for "Not
 * required").
 */
record PiqueteRequest(
		LocalDate dutyDate, ShiftPeriod period, OffsetDateTime startsAt, OffsetDateTime endsAt,
		List<CrewNeed> crew, LicenceClass driverLicenceClass) {

	PiqueteRequest(LocalDate dutyDate, ShiftPeriod period, OffsetDateTime startsAt, OffsetDateTime endsAt,
			List<CrewNeed> crew) {
		this(dutyDate, period, startsAt, endsAt, crew, null);
	}

	boolean onlyDutyDate() {
		return period == null && startsAt == null && endsAt == null && crew == null && driverLicenceClass == null;
	}
}

/**
 * How many people a role needs on the shift.
 */
record CrewNeed(SlotRole role, Integer count, @JsonInclude(JsonInclude.Include.NON_NULL) Boolean requiresTas) {

	CrewNeed(SlotRole role, Integer count) {
		this(role, count, null);
	}

	SlotGroup group() {
		return SlotGroup.of(role, requiresTas);
	}
}

// A slot with its assigned member, and whether that member is coming (SCRUM-70). exceptionalReason is why a supervisor
// assigned them directly, and alertedCoverRequestId the request of a place that nobody took, for a supervisor to do so;
// both only for those who may read them (SCRUM-86)
record SlotResponse(UUID id, SlotRole role, boolean requiresTas, SlotStatus status, UUID memberId, String memberName,
		PresenceStatus presenceStatus, @JsonInclude(JsonInclude.Include.NON_NULL) String exceptionalReason,
		@JsonInclude(JsonInclude.Include.NON_NULL) UUID alertedCoverRequestId) {

	SlotResponse with(String reason, UUID alertedCover) {
		return new SlotResponse(id, role, requiresTas, status, memberId, memberName, presenceStatus, reason, alertedCover);
	}
}

record PiqueteResponse(
		UUID id,
		LocalDate dutyDate,
		ShiftPeriod period,
		Instant startsAt,
		Instant endsAt,
		Integer minimumCrew,
		List<SlotResponse> slots,
		LicenceClass driverLicenceClass) {

	PiqueteResponse withSlots(List<SlotResponse> shown) {
		return new PiqueteResponse(id, dutyDate, period, startsAt, endsAt, minimumCrew, shown, driverLicenceClass);
	}
}

record PresenceRequest(PresenceDecision decision) {

	enum PresenceDecision {
		COMING,
		CANNOT_COME
	}
}

record PresencePrompt(
		UUID slotId,
		UUID assignmentId,
		Instant shiftStartsAt,
		String message) {
}

record PresenceResponse(
		UUID slotId,
		PresenceStatus presenceStatus,
		SlotStatus slotStatus,
		boolean slotFreed) {
}