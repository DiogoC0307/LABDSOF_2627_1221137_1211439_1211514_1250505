package pt.isep.escala.elegibilidadeworker.avaliacao;

import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

/** Every limit the rules check against, for one evaluation. */
@Component
record RuleLimits(HourLimits hours, MinimumRest rest, VolunteerShift volunteerShift) {

	/** The limits sent with the request, and these for those it does not have (ADR 0022, ADR 0024). */
	RuleLimits orReceived(JsonNode request) {
		return new RuleLimits(hours.orReceived(request.path("hourLimits")), rest.orReceived(request.path("minimumRest")),
				volunteerShift.orReceived(request.path("volunteerShiftLimit")));
	}
}
