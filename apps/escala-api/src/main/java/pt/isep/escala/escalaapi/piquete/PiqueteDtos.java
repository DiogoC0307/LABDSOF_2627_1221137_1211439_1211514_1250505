package pt.isep.escala.escalaapi.piquete;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

record CreatePiqueteRequest(LocalDate dutyDate, LocalTime startTime) {

	CreatePiqueteRequest(LocalDate dutyDate) {
		this(dutyDate, null);
	}
}

record PiqueteRequest(
		LocalDate dutyDate, ShiftPeriod period, OffsetDateTime startsAt, OffsetDateTime endsAt,
		List<CrewNeed> crew) {

	boolean onlyDutyDate() {
		return period == null && startsAt == null && endsAt == null && crew == null;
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

// A slot with its assigned member, and whether that member is coming (SCRUM-70)
record SlotResponse(UUID id, SlotRole role, boolean requiresTas, SlotStatus status, UUID memberId, String memberName,
		PresenceStatus presenceStatus) {
}

record PiqueteResponse(
		UUID id,
		LocalDate dutyDate,
		ShiftPeriod period,
		Instant startsAt,
		Instant endsAt,
		Integer minimumCrew,
		List<SlotResponse> slots) {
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