package pt.isep.escala.escalaapi.limits;

import java.time.Instant;

/** The limits, with who changed them last and when: both null while they are the defaults. */
record HourLimitsResponse(HourLimits.ByServiceType weeklyHours, HourLimits.ByServiceType extraHours, String changedBy,
		Instant changedAt) {
}

/** One change of one limit. */
record HourLimitChangeResponse(LimitName limit, int oldValue, int newValue, String changedBy, Instant changedAt) {
}
