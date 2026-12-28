package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import pt.isep.escala.escalaapi.member.LicenceClass;

/**
 * Published weekly shcedule as the supervisor sent it to be published and already checked
 *
 * @param seen who the supervisor last saw on each published shift (SCRUM-202); null when their page did not say
 * @param kept the shifts the supervisor did not change: the publication leaves them, and who is on them, as they are
 */
record PublicationPlan(List<PlannedShift> shifts, List<UUID> deleted, Map<UUID, List<AssignedMember>> seen,
		Set<UUID> kept) {

	PublicationPlan {
		kept = kept == null ? Set.of() : kept; // A plan stored before SCRUM-202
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
