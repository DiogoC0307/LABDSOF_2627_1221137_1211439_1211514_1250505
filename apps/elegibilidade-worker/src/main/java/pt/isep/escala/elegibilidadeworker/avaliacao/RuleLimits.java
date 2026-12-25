package pt.isep.escala.elegibilidadeworker.avaliacao;

import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/** Every limit the rules check against, for one evaluation. */
@Component
record RuleLimits(HourLimits hours, MinimumRest rest, VolunteerShift volunteerShift) {

	/** These limits, with the hour limits sent with the request when it has them (ADR 0022). */
	RuleLimits withReceivedHours(JsonNode hourLimits) {
		return new RuleLimits(hours.orReceived(hourLimits), rest, volunteerShift);
	}
}
