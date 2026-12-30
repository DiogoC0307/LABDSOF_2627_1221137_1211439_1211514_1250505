package pt.isep.escala.escalaapi.limits;

/**
 * The corps' limits, in hours: a member's hours in a week, by service type (ADR 0022), the minimum rest after a shift
 * and how long a volunteer's shift may be (ADR 0024).
 */
public record HourLimits(ByServiceType weeklyHours, ByServiceType extraHours, MinimumRest minimumRest,
		VolunteerShift volunteerShift) {

	public record ByServiceType(int professional, int volunteer) {
	}

	/** RN07. A volunteer is owed afterShortShift after any shift; the other three are for professionals. */
	public record MinimumRest(int afterShortShift, int afterDayShift, int afterNightShift, int afterFullDayShift) {
	}

	/** RN14: a volunteer's shift must be shorter than this. */
	public record VolunteerShift(int shorterThan) {
	}
}
