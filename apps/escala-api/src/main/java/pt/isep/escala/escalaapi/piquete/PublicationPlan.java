package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import pt.isep.escala.escalaapi.member.LicenceClass;

/**
 * Published weekly shcedule as the supervisor sent it to be published and already checked
 *
 * @param seen who the supervisor last saw on each published shift (SCRUM-202); null when their page did not say
 * @param kept the shifts the supervisor did not change, with everyone on them when the week was sent: the publication
 * leaves them, and who is on them, as they are
 */
record PublicationPlan(List<PlannedShift> shifts, List<UUID> deleted, Map<UUID, List<AssignedMember>> seen,
		Map<UUID, Set<UUID>> kept) {

	PublicationPlan {
		kept = kept == null ? Map.of() : kept; // A plan stored before SCRUM-202
	}

	boolean keeps(UUID shift) {
		return kept.containsKey(shift);
	}

	/**
	 * The members on the shift when the week was sent. A slot of a kept shift can have two: one the supervisor put on it
	 * and one who accepted to cover it.
	 */
	Set<UUID> membersOn(PlannedShift shift) {
		return keeps(shift.piqueteId()) ? kept.get(shift.piqueteId()) : shift.slots().stream()
				.map(PlannedSlot::memberId)
				.filter(Objects::nonNull)
				.collect(Collectors.toSet());
	}

	/**
	 * @param key the supervisor's own name for the shift, so the PWA finds it in its draft (a new one has no id yet)
	 * @param created a new shift, which does not exist until the week is published
	 */
	record PlannedShift(String key, UUID piqueteId, boolean created, LocalDate dutyDate, ShiftPeriod period,
			Instant startsAt, Instant endsAt, List<PlannedSlot> slots, LicenceClass driverLicenceClass) {

		// If there's no one assigned to the shift, then the shift cannot be published
		boolean empty() {
			return slots.stream().allMatch(slot -> slot.memberId() == null);
		}
	}

	/**
	 * An assigned member to a specific role on a shift
	 */
	record PlannedSlot(UUID slotId, SlotRole role, UUID memberId, Boolean requiresTas) {

		SlotGroup group() {
			return SlotGroup.of(role, requiresTas);
		}
	}
}
