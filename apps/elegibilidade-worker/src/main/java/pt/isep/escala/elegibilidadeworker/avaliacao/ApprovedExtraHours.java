package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.stream.Collectors;
import pt.isep.escala.elegibilidadeworker.messaging.MalformedEventException;
import tools.jackson.databind.JsonNode;

/**
 * The extra hours a supervisor already approved for the member (SCRUM-84), in each week the slot touches. They share the
 * weekly limit of extra hours with the hours of a direct assignment (ADR 0023).
 *
 * @param byWeek by the Monday of the week; null when the request does not say, as an older message
 */
record ApprovedExtraHours(SortedMap<LocalDate, Duration> byWeek) {

	/** From candidate.approvedExtraHours; a week that is not there has none. */
	static ApprovedExtraHours received(JsonNode candidate) {
		JsonNode weeks = candidate.path("approvedExtraHours");
		if (weeks.isMissingNode()) {
			return new ApprovedExtraHours(null);
		}
		SortedMap<LocalDate, Duration> byWeek = new TreeMap<>();
		for (JsonNode week : weeks) {
			byWeek.put(monday(week), Duration.ofMinutes(week.path("minutes").asLong(0)));
		}
		return new ApprovedExtraHours(byWeek);
	}

	boolean known() {
		return byWeek != null;
	}

	Duration in(LocalDate monday) {
		return byWeek.getOrDefault(monday, Duration.ZERO);
	}

	/** As the evaluation keeps them, in minutes: "2026-11-30=240"; null when they are not known. */
	String text() {
		return known() ? byWeek.entrySet().stream()
				.map(week -> week.getKey() + "=" + week.getValue().toMinutes())
				.collect(Collectors.joining(",")) : null;
	}

	private static LocalDate monday(JsonNode week) {
		try {
			return LocalDate.parse(week.path("monday").asString(""));
		} catch (DateTimeParseException e) {
			throw new MalformedEventException("candidate.approvedExtraHours.monday is not a date");
		}
	}
}
