package pt.isep.escala.escalaapi.limits;

import java.time.Instant;

/**
 * The limits, with who changed them last and when: both null while they are the defaults. The minimum rest has its own
 * pair, as it is another section of the Settings page.
 */
record HourLimitsResponse(HourLimits.ByServiceType weeklyHours, HourLimits.ByServiceType extraHours,
		HourLimits.VolunteerShift volunteerShift, String changedBy, Instant changedAt, HourLimits.MinimumRest minimumRest,
		String minimumRestChangedBy, Instant minimumRestChangedAt) {
}

/** One change of one limit. */
record HourLimitChangeResponse(LimitName limit, int oldValue, int newValue, String changedBy, Instant changedAt) {
}
