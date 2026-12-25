package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.Duration;
import java.time.temporal.ChronoUnit;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.convert.DurationUnit;

/**
 * The corps' minimum rest after a shift (RN07, SCRUM-160), in hours. The three longer rests are for professionals only:
 * a volunteer is owed the short shift's rest after any shift.
 *
 * @param afterShortShift after a shift under 12 h, and after any shift of a volunteer
 * @param afterDayShift after a day shift of 12 h or more, under 24 h
 * @param afterNightShift after a night shift of 12 h or more, under 24 h
 * @param afterFullDayShift after a shift of 24 h
 */
@ConfigurationProperties(prefix = "escala.eligibility.minimum-rest")
record MinimumRest(
		@DurationUnit(ChronoUnit.HOURS) Duration afterShortShift,
		@DurationUnit(ChronoUnit.HOURS) Duration afterDayShift,
		@DurationUnit(ChronoUnit.HOURS) Duration afterNightShift,
		@DurationUnit(ChronoUnit.HOURS) Duration afterFullDayShift) {

	// escala-api sends the shifts within 3 days of the slot (OtherShiftsWindow): a longer rest could not be checked
	static final Duration LONGEST = Duration.ofHours(72);

	private static final Duration LONG_SHIFT = Duration.ofHours(12);
	private static final Duration FULL_DAY_SHIFT = Duration.ofHours(24);

	MinimumRest {
		check(afterShortShift, "after-short-shift");
		check(afterDayShift, "after-day-shift");
		check(afterNightShift, "after-night-shift");
		check(afterFullDayShift, "after-full-day-shift");
	}

	private static void check(Duration rest, String name) {
		if (rest == null || rest.isNegative() || rest.compareTo(LONGEST) > 0) {
			throw new IllegalArgumentException(
					"escala.eligibility.minimum-rest." + name + " must be set, from 0 to " + LONGEST.toHours() + " hours");
		}
	}

	/**
	 * The rest owed after a shift that really lasted this long (ADR 0012).
	 *
	 * @param day whether it is known to be a day shift; when the period was not sent, the longer rest of a night applies
	 */
	Duration after(Duration shift, boolean day, boolean professional) {
		if (!professional || shift.compareTo(LONG_SHIFT) < 0) {
			return afterShortShift;
		}
		if (shift.compareTo(FULL_DAY_SHIFT) >= 0) {
			return afterFullDayShift;
		}
		return day ? afterDayShift : afterNightShift;
	}
}
