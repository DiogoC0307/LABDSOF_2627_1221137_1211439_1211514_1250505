package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.Duration;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.convert.DurationUnit;
import tools.jackson.databind.JsonNode;

/**
 * The corps' limits on a member's hours, one value for professionals and one for volunteers. The admin changes them in
 * escala-api and they come with each request (ADR 0022); the configured ones are for a request without them.
 *
 * @param weeklyHours the most hours in a week, the slot being checked included 
 * @param extraHours the most extra hours
 */
@ConfigurationProperties(prefix = "escala.eligibility")
record HourLimits(ByServiceType weeklyHours, ByServiceType extraHours) {

	private static final String FIELD = "hourLimits";
	private static final Duration WEEK = Duration.ofHours(168);

	HourLimits {
		if (weeklyHours == null || extraHours == null) {
			throw new IllegalArgumentException(
					"escala.eligibility.weekly-hours and escala.eligibility.extra-hours must both be set");
		}
	}

	/** The limits sent with the request (event.hourLimits), or these when it has none. */
	HourLimits orReceived(JsonNode received) {
		if (received.isMissingNode()) {
			return this;
		}
		return new HourLimits(byServiceType(received.path("weeklyHours")), byServiceType(received.path("extraHours")));
	}

	private static ByServiceType byServiceType(JsonNode hours) {
		return new ByServiceType(WholeHours.received(hours.path("professional"), FIELD, WEEK),
				WholeHours.received(hours.path("volunteer"), FIELD, WEEK));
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
