package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.Duration;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.convert.DurationUnit;

/**
 * The corps' limits on a member's hours, one value for professionals and one for volunteers
 *
 * @param weeklyHours the most hours in a week, the slot being checked included 
 * @param extraHours the most extra hours
 */
@ConfigurationProperties(prefix = "escala.eligibility")
record HourLimits(ByServiceType weeklyHours, ByServiceType extraHours) {

	HourLimits {
		if (weeklyHours == null || extraHours == null) {
			throw new IllegalArgumentException(
					"escala.eligibility.weekly-hours and escala.eligibility.extra-hours must both be set");
		}
	}

	// One limit for each service type
	record ByServiceType(
			@DurationUnit(ChronoUnit.HOURS) Duration professional,
			@DurationUnit(ChronoUnit.HOURS) Duration volunteer) {

		ByServiceType {
			if (professional == null || volunteer == null || professional.isNegative() || volunteer.isNegative()) {
				throw new IllegalArgumentException("an hour limit must be set for professionals and volunteers, "
						+ "and not be negative");
			}
		}

		// The limit for PROFESSIONAL or VOLUNTEER
		Optional<Duration> of(String serviceType) {
			return switch (serviceType) {
				case "PROFESSIONAL" -> Optional.of(professional);
				case "VOLUNTEER" -> Optional.of(volunteer);
				default -> Optional.empty();
			};
		}
	}
}
