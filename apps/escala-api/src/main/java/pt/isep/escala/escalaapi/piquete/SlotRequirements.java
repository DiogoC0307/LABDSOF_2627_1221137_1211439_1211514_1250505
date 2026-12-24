package pt.isep.escala.escalaapi.piquete;

import pt.isep.escala.escalaapi.member.LicenceClass;

/**
 * What a slot asks of its member, sent to the worker in AvaliacaoPedida.slot.
 *
 * @param certification TAS when the slot requires it (RN02, SCRUM-168), or null
 * @param licenceClass the driving licence class a Driver slot needs (RN03, SCRUM-161), or null when none is required
 */
record SlotRequirements(String certification, LicenceClass licenceClass) {

	static final SlotRequirements NONE = new SlotRequirements(null, null);

	/** The group's TAS, and the licence class only on a Driver slot. */
	static SlotRequirements of(SlotGroup group, LicenceClass driverLicenceClass) {
		return new SlotRequirements(group.requiredCertification(),
				group.role() == SlotRole.DRIVER ? driverLicenceClass : null);
	}
}
