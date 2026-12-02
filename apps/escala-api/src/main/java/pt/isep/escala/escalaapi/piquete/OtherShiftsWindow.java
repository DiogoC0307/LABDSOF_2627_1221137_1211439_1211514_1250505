package pt.isep.escala.escalaapi.piquete;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;

/**
 * When a member's other shifts matter to the check of a slot: a day either side of it and every
 * week that it touches. 
 * 
 * The worker counts only the hours inside each week, so sending a little more is harmless.
 * Sending less would let a week go over the limit unseen.
 */
final class OtherShiftsWindow {

	private static final Duration NEARBY = Duration.ofDays(1);
	private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

	private OtherShiftsWindow() {
	}

	/** The earlier of a day before the slot and the Monday 00:00 that starts its first week. */
	static Instant from(Instant start) {
		LocalDate monday = LocalDate.ofInstant(start, LISBON).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
		Instant weekStart = monday.atStartOfDay(LISBON).toInstant();
		Instant dayBefore = start.minus(NEARBY);
		return weekStart.isBefore(dayBefore) ? weekStart : dayBefore;
	}

	/** The later of a day after the slot and the Monday 00:00 that ends its last week. */
	static Instant to(Instant end) {
		LocalDate lastDay = LocalDate.ofInstant(end.minusNanos(1), LISBON);
		Instant weekEnd = lastDay.with(TemporalAdjusters.next(DayOfWeek.MONDAY)).atStartOfDay(LISBON).toInstant();
		Instant dayAfter = end.plus(NEARBY);
		return weekEnd.isAfter(dayAfter) ? weekEnd : dayAfter;
	}
}
