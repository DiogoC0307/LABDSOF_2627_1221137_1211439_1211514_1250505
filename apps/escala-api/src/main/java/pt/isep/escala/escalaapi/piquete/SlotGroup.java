package pt.isep.escala.escalaapi.piquete;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * The slots of a shift that are alike: the same role, and the same need for a TAS. 
 * 
 * A shift's crew and the members on it are counted per group, (e.g., "2 drivers, 
 * 1 with TAS" is two groups of one).
 */
record SlotGroup(SlotRole role, boolean requiresTas) {

	static final String TAS = "TAS";

	/** 
	 * In the order of SlotRole; within a role, the slots that require TAS first. 
	 */
	static final Comparator<SlotGroup> ORDER = Comparator.comparing(SlotGroup::role)
			.thenComparing(SlotGroup::requiresTas, Comparator.reverseOrder());

	// Every group, in ORDER.
	static List<SlotGroup> all() {
		List<SlotGroup> groups = new ArrayList<>();
		for (SlotRole role : SlotRole.values()) {
			groups.add(new SlotGroup(role, true));
			groups.add(new SlotGroup(role, false));
		}
		return groups;
	}

	static SlotGroup of(SlotRole role, Boolean requiresTas) {
		return new SlotGroup(role, Boolean.TRUE.equals(requiresTas));
	}

	// TAS, or null when the slot requires no certification.
	String requiredCertification() {
		return requiresTas ? TAS : null;
	}
}
