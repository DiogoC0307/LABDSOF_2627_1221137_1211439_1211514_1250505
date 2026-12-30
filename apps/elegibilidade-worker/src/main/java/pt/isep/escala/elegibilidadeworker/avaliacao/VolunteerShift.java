package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.Duration;
import java.time.temporal.ChronoUnit;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.convert.DurationUnit;
import tools.jackson.databind.JsonNode;

/**
 * How long a volunteer's shift may be (RN14, SCRUM-179). The admin changes it in escala-api and it comes with each
 * request (ADR 0024); the configured one is for a request without it.
 *
 * @param limit the shift must be shorter than this; whole hours, from 1 to 24
 */
@ConfigurationProperties(prefix = "escala.eligibility.volunteer-shift")
record VolunteerShift(@DurationUnit(ChronoUnit.HOURS) Duration limit) {

	private static final Duration LONGEST = Duration.ofHours(24);

	VolunteerShift {
		WholeHours.check(limit, "escala.eligibility.volunteer-shift.limit", LONGEST);
	}

	/** The limit sent with the request (event.volunteerShiftLimit), or this one when it has none. */
	VolunteerShift orReceived(JsonNode received) {
		return received.isMissingNode() ? this
				: new VolunteerShift(WholeHours.received(received, "volunteerShiftLimit", LONGEST));
	}

	/** Whether a shift that really lasts this long (ADR 0012) is short enough. */
	boolean allows(Duration shift) {
		return shift.compareTo(limit) < 0;
	}
}
