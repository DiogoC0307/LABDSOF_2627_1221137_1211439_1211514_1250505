package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.Duration;
import java.time.temporal.ChronoUnit;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.convert.DurationUnit;

/**
 * How long a volunteer's shift may be (RN14, SCRUM-179).
 *
 * @param limit the shift must be shorter than this; whole hours, from 1 to 24
 */
@ConfigurationProperties(prefix = "escala.eligibility.volunteer-shift")
record VolunteerShift(@DurationUnit(ChronoUnit.HOURS) Duration limit) {

	private static final Duration SHORTEST = Duration.ofHours(1);
	private static final Duration LONGEST = Duration.ofHours(24);

	VolunteerShift {
		if (limit == null || limit.compareTo(SHORTEST) < 0 || limit.compareTo(LONGEST) > 0
				|| !limit.equals(limit.truncatedTo(ChronoUnit.HOURS))) {
			throw new IllegalArgumentException("escala.eligibility.volunteer-shift.limit must be set, in whole hours from "
					+ SHORTEST.toHours() + " to " + LONGEST.toHours());
		}
	}

	/** Whether a shift that really lasts this long (ADR 0012) is short enough. */
	boolean allows(Duration shift) {
		return shift.compareTo(limit) < 0;
	}
}
