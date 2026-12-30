package pt.isep.escala.escalaapi.extrahours;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.Collection;
import java.util.Map;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.stream.Collectors;

/**
 * Extra hours by week, Monday to Sunday in Lisbon (ADR 0022). They are real minutes between instants (ADR 0012), so a
 * night when the clock changes counts what it lasted; time across Monday 00:00 is split between the two weeks.
 */
final class WeekHours {

	private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

	private WeekHours() {
	}

	/** The minutes in each week, by its Monday. */
	static SortedMap<LocalDate, Long> split(Instant from, Instant to) {
		SortedMap<LocalDate, Long> minutes = new TreeMap<>();
		for (LocalDate monday = mondayOf(from); start(monday).isBefore(to); monday = monday.plusWeeks(1)) {
			Instant begin = later(from, start(monday));
			Instant end = earlier(to, start(monday.plusWeeks(1)));
			minutes.put(monday, Duration.between(begin, end).toMinutes());
		}
		return minutes;
	}

	/** The minutes of all these requests in each week, by its Monday. */
	static SortedMap<LocalDate, Long> total(Collection<ExtraHoursRequest> requests) {
		return requests.stream()
				.flatMap(request -> split(request.getStartsAt(), request.getEndsAt()).entrySet().stream())
				.collect(Collectors.groupingBy(Map.Entry::getKey, TreeMap::new, Collectors.summingLong(Map.Entry::getValue)));
	}

	static LocalDate mondayOf(Instant instant) {
		return instant.atZone(LISBON).toLocalDate().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
	}

	static Instant start(LocalDate monday) {
		return monday.atStartOfDay(LISBON).toInstant();
	}

	private static Instant later(Instant a, Instant b) {
		return a.isAfter(b) ? a : b;
	}

	private static Instant earlier(Instant a, Instant b) {
		return a.isBefore(b) ? a : b;
	}
}
