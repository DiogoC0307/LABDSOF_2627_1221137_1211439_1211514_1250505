package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.Duration;
import java.time.temporal.ChronoUnit;
import pt.isep.escala.elegibilidadeworker.messaging.MalformedEventException;
import tools.jackson.databind.JsonNode;

/** A limit in whole hours, from 1 to a longest one: the admin sets it so, and the evaluation keeps it in hours. */
final class WholeHours {

	private static final Duration SHORTEST = Duration.ofHours(1);

	private WholeHours() {
	}

	/** Stops the worker from starting when a configured limit is not one. */
	static void check(Duration configured, String property, Duration longest) {
		if (configured == null || configured.compareTo(SHORTEST) < 0 || configured.compareTo(longest) > 0
				|| !configured.equals(configured.truncatedTo(ChronoUnit.HOURS))) {
			throw new IllegalArgumentException(
					property + " must be set, in whole hours from " + SHORTEST.toHours() + " to " + longest.toHours());
		}
	}

	/** The limit sent with the request in this field. */
	static Duration received(JsonNode value, String field, Duration longest) {
		if (!value.isIntegralNumber() || !value.canConvertToInt() || value.intValue() < SHORTEST.toHours()
				|| value.intValue() > longest.toHours()) {
			throw new MalformedEventException(
					field + " is not a whole number of hours from " + SHORTEST.toHours() + " to " + longest.toHours());
		}
		return Duration.ofHours(value.intValue());
	}
}
