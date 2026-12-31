package pt.isep.escala.elegibilidadeworker.avaliacao;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import pt.isep.escala.elegibilidadeworker.messaging.MalformedEventException;
import tools.jackson.databind.JsonNode;

/**
 * The eligibility rules (ADR 0007).
 *
 * RN01: only a member on the active roster can be scheduled.
 * RN02: on a slot that requires a certification (TAS), the member holds it until at least the day the slot starts.
 * Having none counts as expired. A slot that requires none never checks certifications.
 * RN03: on a slot that requires a driving licence class, the member holds a licence of that very class until at least
 * the day the slot starts, as RN02. No class is inferred from another (decided 2026-11-23, SCRUM-161): the admin
 * records C as well as CE. A slot that requires none never checks licences.
 * RN05: a member is never on two shifts at the same time. A shift that starts exactly when the other ends does
 * not overlap it
 * RN06: a member is never scheduled during a period they said they can't come. A period that ends exactly when
 * the shift starts does not overlap it.
 * RN07: between two shifts of a member there is at least the rest owed after the first of them, whichever of the two is
 * the slot (SCRUM-160). Shifts at the same time are RN05 only.
 * RN08: a member past the active-roster age limit is not scheduled. Only withinAgeLimit is sent, never the date of
 * birth (ADR 0008), so who keeps it up to date stays with the admin.
 * RN12: in every week the member's hours, the slot's included, stay at or below the weekly limit for professionals 
 * or for volunteers
 * RN13: a volunteer is not on night shifts on two nights in a row, whichever of the two is the slot (SCRUM-179). Two
 * shifts on the same night are RN05 or RN07.
 * RN14: a volunteer's shift is shorter than the limit (SCRUM-179). Only the slot is checked, not their other shifts.
 *
 * In a direct assignment the supervisor may override RN06 and RN12 only (SCRUM-86, ADR 0023): see {@link #overridable}.
 */
final class EligibilityRules {

	// Stored with every evaluation and sent in AvaliacaoConcluida. A rule added, removed or changed needs a new version
	// in the same pull request (SCRUM-80, contracts/README.md); EngineVersionTest fails when only the rules change
	static final String ENGINE_VERSION = "REGRAS_V7";

	static final String ELIGIBLE = "ELIGIBLE";
	static final String INELIGIBLE = "INELIGIBLE";

	static final String RN01 = "RN01";
	static final String RN02 = "RN02";
	static final String RN03 = "RN03";
	static final String RN05 = "RN05";
	static final String RN06 = "RN06";
	static final String RN07 = "RN07";
	static final String RN08 = "RN08";
	static final String RN12 = "RN12";
	static final String RN13 = "RN13";
	static final String RN14 = "RN14";

	private static final Set<String> CAN_BE_OVERRIDDEN = Set.of(RN06, RN12);

	private static final String DAY = "DAY";
	private static final String NIGHT = "NIGHT";

	private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

	// A night shift that starts before this hour in Lisbon belongs to the night before
	private static final int NIGHT_ENDS_AT = 8;

	private EligibilityRules() {
	}

	// Returns a list of violated rules, empty if none
	static List<String> violated(JsonNode slot, JsonNode candidate, RuleLimits limits) {
		Instant start = instant(slot.path("start"), "slot.start");
		Instant end = instant(slot.path("end"), "slot.end");
		List<String> codes = new ArrayList<>();

		if (!candidate.path("inActiveRoster").asBoolean(false)) {
			codes.add(RN01);
		}

		String required = slot.path("requiredCertification").asString("");
		if (!required.isEmpty() && !holdsOnTheDay(candidate.path("certifications"), "type", required, start)) {
			codes.add(RN02);
		}

		String licenceClass = slot.path("requiredLicenceClass").asString("");
		if (!licenceClass.isEmpty() && !holdsLicence(candidate, licenceClass, start)) {
			codes.add(RN03);
		}

		// Overlaps with other shifts
		List<Shift> shifts = shifts(candidate.path("otherAssignments"), "candidate.otherAssignments");
		List<Period> others = shifts.stream().map(Shift::time).toList();
		if (others.stream().anyMatch(other -> other.overlaps(start, end))) {
			codes.add(RN05);
		}

		if (periods(candidate.path("unavailabilities"), "candidate.unavailabilities").stream()
				.anyMatch(away -> away.overlaps(start, end))) {
			codes.add(RN06);
		}

		Shift asked = new Shift(new Period(start, end), dayOrNight(slot, "slot.period"));
		String serviceType = candidate.path("serviceType").asString("");
		boolean professional = "PROFESSIONAL".equals(serviceType);
		if (shifts.stream().anyMatch(other -> tooSoonAfter(asked, other, limits.rest(), professional)
				|| tooSoonAfter(other, asked, limits.rest(), professional))) {
			codes.add(RN07);
		}

		if (!candidate.path("withinAgeLimit").asBoolean(false)) {
			codes.add(RN08);
		}

		Duration weeklyLimit = hoursOf(candidate, limits.hours().weeklyHours());
		if (overWeeklyLimit(asked.time(), others, week -> weeklyLimit)) {
			codes.add(RN12);
		}

		boolean volunteer = "VOLUNTEER".equals(serviceType);
		if (volunteer && shifts.stream().anyMatch(asked::isTheNightBeforeOrAfter)) {
			codes.add(RN13);
		}

		if (volunteer && !limits.volunteerShift().allows(asked.time().length())) {
			codes.add(RN14);
		}

		return codes;
	}

	/**
	 * Which of these failed rules a supervisor may override, with a reason: none when a rule other than RN06 and RN12
	 * failed. RN12 only while, in every week the slot touches, the hours above the weekly limit fit in the member's
	 * extra hours, less those already approved; and not when the request does not say how many were approved.
	 */
	static List<String> overridable(List<String> violated, JsonNode slot, JsonNode candidate, RuleLimits limits) {
		if (!CAN_BE_OVERRIDDEN.containsAll(violated)) {
			return List.of();
		}
		return violated.stream()
				.filter(rule -> !RN12.equals(rule) || withinExtraHours(slot, candidate, limits.hours()))
				.toList();
	}

	private static boolean withinExtraHours(JsonNode slot, JsonNode candidate, HourLimits limits) {
		ApprovedExtraHours approved = ApprovedExtraHours.received(candidate);
		if (!approved.known()) {
			return false;
		}
		Duration weekly = hoursOf(candidate, limits.weeklyHours());
		Duration extra = hoursOf(candidate, limits.extraHours());
		return !overWeeklyLimit(period(slot, "slot"), periods(candidate.path("otherAssignments"), "candidate.otherAssignments"),
				week -> {
					Duration left = extra.minus(approved.in(week));
					return left.isNegative() ? weekly : weekly.plus(left);
				});
	}

	static String result(List<String> violated) {
		return violated.isEmpty() ? ELIGIBLE : INELIGIBLE;
	}

	/**
	 * Whether the member holds the certification or licence, named in the given field, on the day the slot starts in
	 * Lisbon (decided 2026-11-23, SCRUM-42). It counts until the end of its expiry day, so a night slot that starts on
	 * that day is still covered.
	 */
	private static boolean holdsOnTheDay(JsonNode held, String field, String wanted, Instant start) {
		LocalDate slotDay = LocalDate.ofInstant(start, LISBON);
		for (JsonNode each : held) {
			if (wanted.equals(each.path(field).asString("")) && !expiresOn(each).isBefore(slotDay)) {
				return true;
			}
		}
		return false;
	}

	/**
	 * RN03: with licences (and their expiry dates) the licence must be valid on the day the slot starts; an older
	 * message has only licenceClasses, with no dates, and then the class alone is checked.
	 */
	private static boolean holdsLicence(JsonNode candidate, String licenceClass, Instant start) {
		JsonNode licences = candidate.path("licences");
		if (licences.isArray()) {
			return holdsOnTheDay(licences, "class", licenceClass, start);
		}
		for (JsonNode held : candidate.path("licenceClasses")) {
			if (licenceClass.equals(held.asString(""))) {
				return true;
			}
		}
		return false;
	}

	private static LocalDate expiresOn(JsonNode held) {
		try {
			return LocalDate.parse(held.path("expiresOn").asString(""));
		} catch (DateTimeParseException e) {
			throw new MalformedEventException("candidate expiresOn is not a date");
		}
	}

	// RN07: whether the next shift starts after the first one ends, but before the rest owed after it is over
	private static boolean tooSoonAfter(Shift first, Shift next, MinimumRest rest, boolean professional) {
		Duration rested = Duration.between(first.time().end(), next.time().start());
		Duration owed = rest.after(first.time().length(), first.day(), professional);
		return !rested.isNegative() && rested.compareTo(owed) < 0;
	}

	private static List<Shift> shifts(JsonNode assignments, String field) {
		List<Shift> read = new ArrayList<>();
		for (JsonNode each : assignments) {
			read.add(new Shift(period(each, field), dayOrNight(each, field + ".period")));
		}
		return read;
	}

	// DAY, NIGHT, or empty: an older message has no period
	private static String dayOrNight(JsonNode shift, String field) {
		String period = shift.path("period").asString("");
		if (!period.isEmpty() && !DAY.equals(period) && !NIGHT.equals(period)) {
			throw new MalformedEventException(field + " is not DAY or NIGHT");
		}
		return period;
	}

	private static Duration hoursOf(JsonNode candidate, HourLimits.ByServiceType limit) {
		return limit.of(candidate.path("serviceType").asString(""))
				.orElseThrow(() -> new MalformedEventException("candidate.serviceType is not PROFESSIONAL or VOLUNTEER"));
	}

	// RN12: whether any week the slot touches goes over its limit with it; each week is named by its Monday
	private static boolean overWeeklyLimit(Period slot, List<Period> others, Function<LocalDate, Duration> limit) {
		LocalDate first = LocalDate.ofInstant(slot.start(), LISBON).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
		for (Period week = week(first); week.start().isBefore(slot.end()); week = week(week.end())) {
			Duration hours = slot.within(week);
			for (Period other : others) {
				hours = hours.plus(other.within(week));
			}
			if (hours.compareTo(limit.apply(LocalDate.ofInstant(week.start(), LISBON))) > 0) {
				return true;
			}
		}
		return false;
	}

	// From Monday 00:00 to the next Monday 00:00
	private static Period week(LocalDate monday) {
		return new Period(monday.atStartOfDay(LISBON).toInstant(), monday.plusWeeks(1).atStartOfDay(LISBON).toInstant());
	}

	private static Period week(Instant monday) {
		return week(LocalDate.ofInstant(monday, LISBON));
	}

	private static List<Period> periods(JsonNode periods, String field) {
		List<Period> read = new ArrayList<>();
		for (JsonNode period : periods) {
			read.add(period(period, field));
		}
		return read;
	}

	private static Period period(JsonNode period, String field) {
		return new Period(instant(period.path("start"), field + ".start"), instant(period.path("end"), field + ".end"));
	}

	private static Instant instant(JsonNode value, String field) {
		try {
			return Instant.parse(value.asString(""));
		} catch (DateTimeParseException e) {
			throw new MalformedEventException(field + " is not an instant");
		}
	}

	// A shift and its period: DAY, NIGHT, or empty when it is not known
	private record Shift(Period time, String period) {

		boolean day() {
			return DAY.equals(period);
		}

		boolean night() {
			return NIGHT.equals(period);
		}

		// RN13: whether both are known to be night shifts, on two nights in a row
		boolean isTheNightBeforeOrAfter(Shift other) {
			return night() && other.night() && Math.abs(ChronoUnit.DAYS.between(nightOf(), other.nightOf())) == 1;
		}

		// The date in Lisbon of the evening its night begins
		private LocalDate nightOf() {
			return LocalDateTime.ofInstant(time.start(), LISBON).minusHours(NIGHT_ENDS_AT).toLocalDate();
		}
	}

	private record Period(Instant start, Instant end) {

		// Touching ends do not overlap: a shift that starts exactly when the other ends is not at the same time
		boolean overlaps(Instant from, Instant to) {
			return start.isBefore(to) && from.isBefore(end);
		}

		// The real time it lasts, whatever the clock shows (ADR 0012)
		Duration length() {
			return Duration.between(start, end);
		}

		// How much of this period falls inside the other one
		Duration within(Period other) {
			Instant from = start.isAfter(other.start) ? start : other.start;
			Instant to = end.isBefore(other.end) ? end : other.end;
			return from.isBefore(to) ? Duration.between(from, to) : Duration.ZERO;
		}
	}
}
