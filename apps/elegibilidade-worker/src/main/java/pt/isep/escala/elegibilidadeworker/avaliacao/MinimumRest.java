package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.Duration;
import java.time.temporal.ChronoUnit;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.convert.DurationUnit;
import tools.jackson.databind.JsonNode;

/**
 * The corps' minimum rest after a shift (RN07, SCRUM-160), in whole hours from 1 to 72: one for the volunteers, and four
 * for the professionals. The admin changes them in escala-api and they come with each request (ADR 0024); the configured
 * ones are for a request without them.
 *
 * @param afterVolunteerShift after any shift of a volunteer
 * @param afterShortShift after a shift under 12 h
 * @param afterDayShift after a day shift of 12 h or more, under 24 h
 * @param afterNightShift after a night shift of 12 h or more, under 24 h
 * @param afterFullDayShift after a shift of 24 h
 */
@ConfigurationProperties(prefix = "escala.eligibility.minimum-rest")
record MinimumRest(
		@DurationUnit(ChronoUnit.HOURS) Duration afterVolunteerShift,
		@DurationUnit(ChronoUnit.HOURS) Duration afterShortShift,
		@DurationUnit(ChronoUnit.HOURS) Duration afterDayShift,
		@DurationUnit(ChronoUnit.HOURS) Duration afterNightShift,
		@DurationUnit(ChronoUnit.HOURS) Duration afterFullDayShift) {

	// escala-api sends the shifts within 3 days of the slot (OtherShiftsWindow): a longer rest could not be checked
	static final Duration LONGEST = Duration.ofHours(72);

	private static final String PREFIX = "escala.eligibility.minimum-rest.";

	private static final Duration LONG_SHIFT = Duration.ofHours(12);
	private static final Duration FULL_DAY_SHIFT = Duration.ofHours(24);

	MinimumRest {
		WholeHours.check(afterVolunteerShift, PREFIX + "after-volunteer-shift", LONGEST);
		WholeHours.check(afterShortShift, PREFIX + "after-short-shift", LONGEST);
		WholeHours.check(afterDayShift, PREFIX + "after-day-shift", LONGEST);
		WholeHours.check(afterNightShift, PREFIX + "after-night-shift", LONGEST);
		WholeHours.check(afterFullDayShift, PREFIX + "after-full-day-shift", LONGEST);
	}

	/** The rests sent with the request (event.minimumRest), or these when it has none. */
	MinimumRest orReceived(JsonNode received) {
		if (received.isMissingNode()) {
			return this;
		}
		return new MinimumRest(received(received, "afterVolunteerShift"), received(received, "afterShortShift"),
				received(received, "afterDayShift"), received(received, "afterNightShift"),
				received(received, "afterFullDayShift"));
	}

	private static Duration received(JsonNode rests, String name) {
		return WholeHours.received(rests.path(name), "minimumRest." + name, LONGEST);
	}

	/**
	 * The rest owed after a shift that really lasted this long (ADR 0012).
	 *
	 * @param day whether it is known to be a day shift; when the period was not sent, the longer rest of a night applies
	 */
	Duration after(Duration shift, boolean day, boolean professional) {
		if (!professional) {
			return afterVolunteerShift;
		}
		if (shift.compareTo(LONG_SHIFT) < 0) {
			return afterShortShift;
		}
		if (shift.compareTo(FULL_DAY_SHIFT) >= 0) {
			return afterFullDayShift;
		}
		return day ? afterDayShift : afterNightShift;
	}
}
