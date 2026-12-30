package pt.isep.escala.elegibilidadeworker.avaliacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import pt.isep.escala.elegibilidadeworker.messaging.MalformedEventException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** Which failed rules a supervisor may override in a direct assignment (SCRUM-86, ADR 0023). */
class OverridableRulesTest {

	private static final ObjectMapper JSON = new ObjectMapper();

	private static final String PROFESSIONAL = "PROFESSIONAL";

	// The defaults: 40 h a week and 10 h of extra hours for professionals, 24 h and 8 h for volunteers
	private static final RuleLimits LIMITS = new RuleLimits(
			new HourLimits(new HourLimits.ByServiceType(Duration.ofHours(40), Duration.ofHours(24)),
					new HourLimits.ByServiceType(Duration.ofHours(10), Duration.ofHours(8))),
			new MinimumRest(Duration.ofHours(11), Duration.ofHours(11), Duration.ofHours(24), Duration.ofHours(48), Duration.ofHours(72)),
			new VolunteerShift(Duration.ofHours(12)));

	private static final LocalDate MONDAY = LocalDate.parse("2026-11-30");
	private static final LocalDate NEXT_MONDAY = MONDAY.plusWeeks(1);

	// Saturday from 06:00, 8 h
	private static final JsonNode SATURDAY = slot("2026-12-05T06:00:00Z", "2026-12-05T14:00:00Z");

	// Sunday 20:00 to Monday 04:00: 4 h in each week
	private static final JsonNode TWO_WEEKS = slot("2026-12-06T20:00:00Z", "2026-12-07T04:00:00Z");

	@ParameterizedTest(name = "{0} with {1} h {2} min in the week, {3} min of them approved extra hours: overridable {4}")
	@CsvSource({
			"PROFESSIONAL, 50, 0, 0, true",
			"PROFESSIONAL, 50, 1, 0, false",
			"PROFESSIONAL, 46, 0, 240, true",
			"PROFESSIONAL, 46, 1, 240, false",
			"PROFESSIONAL, 40, 1, 600, false",
			"PROFESSIONAL, 40, 1, 900, false",
			"VOLUNTEER, 32, 0, 0, true",
			"VOLUNTEER, 32, 1, 0, false" })
	@DisplayName("TC-SCRUM-86-04 RN12 can be overridden up to the weekly limit plus the extra hours not yet approved, to the minute")
	void upToTheExtraHours(String serviceType, long hours, long minutes, long approved, boolean overridable) {
		Duration others = Duration.ofHours(hours).plusMinutes(minutes).minusHours(8);
		ObjectNode candidate = member(serviceType);
		approve(candidate, MONDAY, approved);
		// The other hours, from Monday to Friday, or to Wednesday for a volunteer
		addShifts(candidate, MONDAY, PROFESSIONAL.equals(serviceType) ? 5 : 3, others);

		assertThat(EligibilityRules.violated(SATURDAY, candidate, LIMITS)).containsExactly("RN12");
		assertThat(overridable(SATURDAY, candidate)).isEqualTo(overridable ? List.of("RN12") : List.of());
	}

	@Test
	@DisplayName("TC-SCRUM-86-04 a shift that touches two weeks: the hours must fit in both, each with its own approved extra hours")
	void aShiftInTwoWeeks() {
		ObjectNode both = member(PROFESSIONAL);
		addShifts(both, MONDAY, 6, Duration.ofHours(46));
		addShifts(both, NEXT_MONDAY.plusDays(1), 6, Duration.ofHours(46));
		approve(both, MONDAY, 0);
		assertThat(overridable(TWO_WEEKS, both)).containsExactly("RN12");

		approve(both, NEXT_MONDAY, 1);
		assertThat(overridable(TWO_WEEKS, both)).isEmpty();

		ObjectNode overInTheSecond = member(PROFESSIONAL);
		addShifts(overInTheSecond, NEXT_MONDAY.plusDays(1), 6, Duration.ofHours(46).plusMinutes(1));
		approve(overInTheSecond, MONDAY, 0);
		assertThat(overridable(TWO_WEEKS, overInTheSecond)).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-86-04 a week within the weekly limit needs no override, however many extra hours were approved in it")
	void onlyTheWeekAboveTheLimitCounts() {
		ObjectNode candidate = member(PROFESSIONAL);
		addShifts(candidate, MONDAY, 6, Duration.ofHours(46));
		addShifts(candidate, NEXT_MONDAY.plusDays(1), 4, Duration.ofHours(32));
		approve(candidate, NEXT_MONDAY, 900);
		assertThat(overridable(TWO_WEEKS, candidate)).containsExactly("RN12");
	}

	@Test
	@DisplayName("TC-SCRUM-86-03 an unavailable member can be overridden, also when over the weekly limit; above the extra hours only RN06 is left, which is not enough")
	void unavailable() {
		ObjectNode candidate = member(PROFESSIONAL);
		approve(candidate, MONDAY, 0);
		candidate.putArray("unavailabilities").addObject().put("start", "2026-12-05T00:00:00Z")
				.put("end", "2026-12-06T00:00:00Z");
		assertThat(overridable(SATURDAY, candidate)).containsExactly("RN06");

		addShifts(candidate, MONDAY, 5, Duration.ofHours(42));
		assertThat(overridable(SATURDAY, candidate)).containsExactly("RN06", "RN12");

		approve(candidate, MONDAY, 1);
		assertThat(overridable(SATURDAY, candidate)).containsExactly("RN06");
	}

	@ParameterizedTest
	@ValueSource(strings = { "RN01", "RN02", "RN03", "RN05", "RN07", "RN08", "RN13", "RN14" })
	@DisplayName("TC-SCRUM-86-05 any other rule can't be overridden, and with it neither can RN06 nor RN12")
	void anyOtherRule(String rule) {
		ObjectNode candidate = member(PROFESSIONAL);
		approve(candidate, MONDAY, 0);
		for (List<String> violated : List.of(List.of(rule), List.of(rule, "RN06"), List.of(rule, "RN12"))) {
			assertThat(EligibilityRules.overridable(violated, SATURDAY, candidate, LIMITS)).isEmpty();
		}
	}

	@Test
	@DisplayName("TC-SCRUM-86-04 a request that does not say the approved extra hours, as an older one, does not let RN12 be overridden")
	void approvedExtraHoursNotKnown() {
		ObjectNode candidate = member(PROFESSIONAL);
		addShifts(candidate, MONDAY, 5, Duration.ofHours(33));
		assertThat(overridable(SATURDAY, candidate)).isEmpty();
	}

	@Test
	@DisplayName("Approved extra hours of a week that is not a date are a malformed event")
	void aWeekThatIsNotADate() {
		ObjectNode candidate = member(PROFESSIONAL);
		candidate.putArray("approvedExtraHours").addObject().put("monday", "W49").put("minutes", 1);
		assertThatThrownBy(() -> ApprovedExtraHours.received(candidate)).isInstanceOf(MalformedEventException.class);
	}

	private static List<String> overridable(JsonNode slot, JsonNode candidate) {
		return EligibilityRules.overridable(EligibilityRules.violated(slot, candidate, LIMITS), slot, candidate, LIMITS);
	}

	private static JsonNode slot(String start, String end) {
		return JSON.createObjectNode().put("start", start).put("end", end);
	}

	private static ObjectNode member(String serviceType) {
		return (ObjectNode) JSON.readTree("""
				{"serviceType":"%s","inActiveRoster":true,"withinAgeLimit":true,"certifications":[],"licenceClasses":[],
				 "unavailabilities":[],"otherAssignments":[]}
				""".formatted(serviceType));
	}

	// The approved minutes of that week only
	private static void approve(ObjectNode candidate, LocalDate monday, long minutes) {
		candidate.putArray("approvedExtraHours").addObject().put("monday", monday.toString()).put("minutes", minutes);
	}

	// These hours over as many days in a row, one shift a day from 06:00
	private static void addShifts(ObjectNode candidate, LocalDate firstDay, int days, Duration hours) {
		List<Duration> each = new ArrayList<>();
		Duration left = hours;
		for (int remaining = days; remaining > 0; remaining--) {
			Duration shift = Duration.ofMinutes(left.toMinutes() / remaining);
			each.add(shift);
			left = left.minus(shift);
		}
		ArrayNode shifts = (ArrayNode) candidate.get("otherAssignments");
		for (int day = 0; day < days; day++) {
			Instant start = firstDay.plusDays(day).atTime(6, 0).toInstant(ZoneOffset.UTC);
			shifts.addObject().put("start", start.toString()).put("end", start.plus(each.get(day)).toString());
		}
	}
}
