package pt.isep.escala.elegibilidadeworker.avaliacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import pt.isep.escala.elegibilidadeworker.messaging.MalformedEventException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

class EligibilityRulesTest {

	private static final ObjectMapper JSON = new ObjectMapper();

	// The defaults in application.properties: 40 h a week for professionals, 24 h for volunteers
	private static final HourLimits LIMITS = limits(24);

	// Their defaults: 11 h for volunteers and after a short shift, and 24, 48 and 72 h after the long ones of professionals
	private static final MinimumRest REST = new MinimumRest(Duration.ofHours(11), Duration.ofHours(11), Duration.ofHours(24),
			Duration.ofHours(48), Duration.ofHours(72));

	// Its default: a volunteer's shift is under 12 h
	private static final VolunteerShift VOLUNTEER_SHIFT = new VolunteerShift(Duration.ofHours(12));

	private static final String SIXTEEN_HOURS = """
			[{"start":"2026-11-30T06:00:00Z","end":"2026-11-30T14:00:00Z"},
			 {"start":"2026-12-02T06:00:00Z","end":"2026-12-02T14:00:00Z"}]
			""";
	private static final String TWENTY_HOURS = """
			[{"start":"2026-11-30T06:00:00Z","end":"2026-11-30T14:00:00Z"},
			 {"start":"2026-12-02T08:00:00Z","end":"2026-12-02T20:00:00Z"}]
			""";

	private static final String SATURDAY_MORNING = """
			{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2026-12-05T06:00:00Z","end":"2026-12-05T14:00:00Z"}
			""";

	@Test
	@DisplayName("A free member on the active roster is ELIGIBLE")
	void aFreeActiveMemberIsEligible() {
		assertThat(violated(slot(), candidate(true, "[]", "[]"))).isEmpty();
		assertThat(EligibilityRules.result(violated(slot(), candidate(true, "[]", "[]"))))
				.isEqualTo("ELIGIBLE");
	}

	@Test
	@DisplayName("TC-SCRUM-65-04 a member who is not on the active roster breaks RN01")
	void notOnTheActiveRoster() {
		assertThat(violated(slot(), candidate(false, "[]", "[]"))).containsExactly("RN01");
	}

	@Test
	@DisplayName("TC-SCRUM-65-17 a member on another shift at the same time breaks RN05")
	void anotherShiftAtTheSameTime() {
		String other = "[{\"start\":\"2026-12-05T10:00:00Z\",\"end\":\"2026-12-05T18:00:00Z\"}]";
		assertThat(violated(slot(), candidate(true, "[]", other))).containsExactly("RN05");
	}

	@Test
	@DisplayName("TC-SCRUM-65-18 a shift that ends exactly when this one starts is not an overlap: it is RN07 that refuses it")
	void aShiftThatEndsWhenThisOneStarts() {
		String other = "[{\"start\":\"2026-12-04T22:00:00Z\",\"end\":\"2026-12-05T06:00:00Z\"}]";
		assertThat(violated(slot(), candidate(true, "[]", other))).containsExactly("RN07");
	}

	@Test
	@DisplayName("TC-SCRUM-65-19 a night shift from 20:00 to 08:00 overlaps a shift from 06:00 the next morning")
	void aNightShiftOverlapsTheNextMorning() {
		String night = "[{\"start\":\"2026-12-04T20:00:00Z\",\"end\":\"2026-12-05T08:00:00Z\"}]";
		assertThat(violated(slot(), candidate(true, "[]", night))).containsExactly("RN05");
	}

	@Test
	@DisplayName("TC-SCRUM-65-02 a member who can't come during the shift breaks RN06")
	void unavailableDuringTheShift() {
		String saturday = "[{\"start\":\"2026-12-05T00:00:00Z\",\"end\":\"2026-12-06T00:00:00Z\"}]";
		assertThat(violated(slot(), candidate(true, saturday, "[]"))).containsExactly("RN06");
	}

	@Test
	@DisplayName("TC-SCRUM-65-21 a period that ends exactly when the shift starts is not an overlap")
	void unavailableUntilTheShiftStarts() {
		String night = "[{\"start\":\"2026-12-04T22:00:00Z\",\"end\":\"2026-12-05T06:00:00Z\"}]";
		assertThat(violated(slot(), candidate(true, night, "[]"))).isEmpty();
	}

	@Test
	@DisplayName("Every broken rule is listed, in rule order, and the result is INELIGIBLE")
	void everyBrokenRuleIsListed() {
		String period = "[{\"start\":\"2026-12-05T12:00:00Z\",\"end\":\"2026-12-05T13:00:00Z\"}]";
		JsonNode candidate = candidate(false, period, period);
		assertThat(violated(slot(), candidate)).containsExactly("RN01", "RN05", "RN06");
		assertThat(EligibilityRules.result(violated(slot(), candidate))).isEqualTo("INELIGIBLE");
	}

	@Test
	@DisplayName("TC-SCRUM-168-02 a member whose TAS expired the day before a slot that requires TAS breaks RN02")
	void tasExpiredTheDayBefore() {
		assertThat(violated(tasSlot(SATURDAY_MORNING), withTas("2026-12-04"))).containsExactly("RN02");
	}

	@Test
	@DisplayName("TC-SCRUM-168-03 a member whose TAS expires a month after the slot is ELIGIBLE")
	void tasValidForAnotherMonth() {
		assertThat(violated(tasSlot(SATURDAY_MORNING), withTas("2027-01-05"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-168-04 a member whose TAS expires on the day the slot starts is ELIGIBLE")
	void tasExpiresOnTheSlotDay() {
		assertThat(violated(tasSlot(SATURDAY_MORNING), withTas("2026-12-05"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-168-05 a night slot that starts on the TAS expiry day is ELIGIBLE: the start counts")
	void aNightSlotThatStartsOnTheExpiryDay() {
		String night = """
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2026-12-05T20:00:00Z","end":"2026-12-06T07:00:00Z"}
				""";
		assertThat(violated(tasSlot(night), withTas("2026-12-05"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-168-06 a slot at 00:30 in Lisbon the day after the expiry, in summer (still the expiry day in UTC), breaks RN02")
	void theDayIsTheOneInLisbon() {
		// 2027-07-15 00:30 in Lisbon (WEST, UTC+1) is 2027-07-14 23:30 in UTC
		String afterMidnight = """
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2027-07-14T23:30:00Z","end":"2027-07-15T07:30:00Z"}
				""";
		assertThat(violated(tasSlot(afterMidnight), withTas("2027-07-14"))).containsExactly("RN02");
	}

	@Test
	@DisplayName("A member with no TAS breaks RN02 on a slot that requires TAS, and another certification does not count")
	void noTasIsLikeAnExpiredOne() {
		JsonNode slot = tasSlot(SATURDAY_MORNING);
		assertThat(violated(slot, candidate(true, "[]", "[]"))).containsExactly("RN02");
		assertThat(violated(slot, withCertifications("[{\"type\":\"TAT\",\"expiresOn\":\"2030-01-01\"}]")))
				.containsExactly("RN02");
	}

	@Test
	@DisplayName("TC-SCRUM-168-08 on a slot that requires no TAS, a member with an expired TAS or none is ELIGIBLE")
	void aSlotWithoutTasDoesNotCheckCertifications() {
		assertThat(violated(slot(), withTas("2020-01-01"))).isEmpty();
		assertThat(violated(slot(), candidate(true, "[]", "[]"))).isEmpty();
		JsonNode explicitNull = JSON.readTree("""
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2026-12-05T06:00:00Z","end":"2026-12-05T14:00:00Z",
				 "requiredCertification":null,"requiredLicenceClass":null}
				""");
		assertThat(violated(explicitNull, withTas("2020-01-01"))).isEmpty();
	}

	@Test
	@DisplayName("RN02 is listed in rule order with the others")
	void rn02InRuleOrder() {
		String period = "[{\"start\":\"2026-12-05T12:00:00Z\",\"end\":\"2026-12-05T13:00:00Z\"}]";
		assertThat(violated(tasSlot(SATURDAY_MORNING), candidate(false, period, period)))
				.containsExactly("RN01", "RN02", "RN05", "RN06");
	}

	@Test
	@DisplayName("A certification expiry that is not a date is a malformed event")
	void anUnreadableExpiryIsMalformed() {
		JsonNode slot = tasSlot(SATURDAY_MORNING);
		JsonNode candidate = withTas("soon");
		assertThatThrownBy(() -> violated(slot, candidate))
				.isInstanceOf(MalformedEventException.class);
	}

	@Test
	@DisplayName("A period that is not an instant is a malformed event, not a guess")
	void anUnreadablePeriodIsMalformed() {
		String broken = "[{\"start\":\"Saturday\",\"end\":\"2026-12-05T13:00:00Z\"}]";
		JsonNode slot = slot();
		JsonNode candidate = candidate(true, broken, "[]");
		assertThatThrownBy(() -> violated(slot, candidate))
				.isInstanceOf(MalformedEventException.class);
	}

	@Test
	@DisplayName("TC-SCRUM-169-02 a volunteer whose week stays below the weekly limit with the slot is ELIGIBLE")
	void belowTheWeeklyLimit() {
		// 8 h on Monday and 8 h on this Saturday: 16 h of 24
		String monday = """
				[{"start":"2026-11-30T06:00:00Z","end":"2026-11-30T14:00:00Z"}]
				""";
		assertThat(violated(slot(), member("VOLUNTEER", monday))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-169-03 a volunteer whose week goes above the weekly limit with the slot breaks RN12")
	void aboveTheWeeklyLimit() {
		// 20 h on Monday and Wednesday and 8 h on this Saturday: 28 h of 24
		JsonNode volunteer = member("VOLUNTEER", TWENTY_HOURS);
		assertThat(violated(slot(), volunteer)).containsExactly("RN12");
		assertThat(EligibilityRules.result(violated(slot(), volunteer))).isEqualTo("INELIGIBLE");
	}

	@Test
	@DisplayName("TC-SCRUM-169-04 a volunteer whose week is exactly at the weekly limit with the slot is ELIGIBLE")
	void exactlyAtTheWeeklyLimit() {
		// 16 h on Monday and Wednesday and 8 h on this Saturday: 24 h of 24
		assertThat(violated(slot(), member("VOLUNTEER", SIXTEEN_HOURS))).isEmpty();
	}

	@Test
	@DisplayName("The weekly limit is the one for the member's service type: the same 28 h are within a professional's 40")
	void theLimitFollowsTheServiceType() {
		assertThat(violated(slot(), member("PROFESSIONAL", TWENTY_HOURS))).isEmpty();
		assertThat(violated(slot(), member("VOLUNTEER", TWENTY_HOURS))).containsExactly("RN12");
	}

	@Test
	@DisplayName("TC-SCRUM-169-01 a changed weekly limit is used with no code change")
	void aChangedLimitIsUsed() {
		JsonNode volunteer = member("VOLUNTEER", SIXTEEN_HOURS);
		assertThat(violated(slot(), volunteer)).isEmpty();
		assertThat(EligibilityRules.violated(slot(), volunteer, new RuleLimits(limits(23), REST, VOLUNTEER_SHIFT))).containsExactly("RN12");
	}

	@Test
	@DisplayName("Shifts of another week do not count, and one that crosses into the week counts only for its hours in it")
	void onlyTheHoursInTheWeekCount() {
		// Sunday 29 Nov 12:00 to Monday 30 Nov 08:00 is 20 h, of which 8 are in this week: with the slot, 16 h of 24
		String crossing = """
				[{"start":"2026-11-29T12:00:00Z","end":"2026-11-30T08:00:00Z"}]
				""";
		assertThat(violated(slot(), member("VOLUNTEER", crossing))).isEmpty();
		String lastWeek = """
				[{"start":"2026-11-28T00:00:00Z","end":"2026-11-29T20:00:00Z"}]
				""";
		assertThat(violated(slot(), member("VOLUNTEER", lastWeek))).isEmpty();
	}

	@Test
	@DisplayName("A slot from Sunday night to Monday morning is checked in both weeks it touches")
	void aSlotThatCrossesIntoTheNextWeek() {
		JsonNode sundayNight = JSON.readTree("""
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2026-12-06T21:00:00Z","end":"2026-12-07T08:00:00Z"}
				""");
		// Next week already has 24 h; the slot's 8 h on Monday take it to 32
		String nextWeek = """
				[{"start":"2026-12-08T06:00:00Z","end":"2026-12-08T18:00:00Z"},
				 {"start":"2026-12-09T06:00:00Z","end":"2026-12-09T18:00:00Z"}]
				""";
		assertThat(violated(sundayNight, member("VOLUNTEER", nextWeek))).containsExactly("RN12");
		assertThat(violated(sundayNight, member("VOLUNTEER", "[]"))).isEmpty();
	}

	@Test
	@DisplayName("Hours come from the instants: the night the clocks go forward, 21:00 to 09:00 in Lisbon is 11 h")
	void hoursComeFromTheInstants() {
		// 27 Mar 2027 21:00 WET to 28 Mar 09:00 WEST is 11 h, not the 12 h the wall clock shows: 24 h of 24 with Monday's
		JsonNode dstNight = JSON.readTree("""
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2027-03-27T21:00:00Z","end":"2027-03-28T08:00:00Z"}
				""");
		String monday = """
				[{"start":"2027-03-22T06:00:00Z","end":"2027-03-22T19:00:00Z"}]
				""";
		assertThat(violated(dstNight, member("VOLUNTEER", monday))).isEmpty();
	}

	@Test
	@DisplayName("RN12 is listed in rule order with the others")
	void rn12InRuleOrder() {
		String busy = """
				[{"start":"2026-12-05T12:00:00Z","end":"2026-12-05T13:00:00Z"},
				 {"start":"2026-12-01T00:00:00Z","end":"2026-12-02T00:00:00Z"}]
				""";
		assertThat(violated(slot(), candidate(false, busy, busy))).containsExactly("RN01", "RN05", "RN06", "RN12");
	}

	@Test
	@DisplayName("A service type that is neither PROFESSIONAL nor VOLUNTEER is a malformed event")
	void anUnknownServiceTypeIsMalformed() {
		JsonNode slot = slot();
		JsonNode candidate = member("CONTRACTOR", "[]");
		assertThatThrownBy(() -> violated(slot, candidate)).isInstanceOf(MalformedEventException.class);
	}

	@Test
	@DisplayName("TC-SCRUM-161-01 a member with a valid class C licence is ELIGIBLE for a slot that needs class C")
	void aValidLicenceOfTheClass() {
		assertThat(violated(licenceSlot(SATURDAY_MORNING, "C"), withLicences("[{\"class\":\"C\",\"expiresOn\":\"2030-01-01\"}]")))
				.isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-161-02 a member with only class B breaks RN03 on a slot that needs class C")
	void onlyClassB() {
		JsonNode classB = withLicences("[{\"class\":\"B\",\"expiresOn\":\"2030-01-01\"}]");
		assertThat(violated(licenceSlot(SATURDAY_MORNING, "C"), classB)).containsExactly("RN03");
		assertThat(EligibilityRules.result(violated(licenceSlot(SATURDAY_MORNING, "C"), classB))).isEqualTo("INELIGIBLE");
		assertThat(violated(licenceSlot(SATURDAY_MORNING, "C"), candidate(true, "[]", "[]"))).containsExactly("RN03");
	}

	@Test
	@DisplayName("TC-SCRUM-161-03 a licence counts on its expiry day, not the day after, on the slot's start day in Lisbon")
	void aLicenceCountsOnItsExpiryDay() {
		JsonNode slot = licenceSlot(SATURDAY_MORNING, "C");
		assertThat(violated(slot, withLicences("[{\"class\":\"C\",\"expiresOn\":\"2026-12-05\"}]"))).isEmpty();
		assertThat(violated(slot, withLicences("[{\"class\":\"C\",\"expiresOn\":\"2026-12-04\"}]"))).containsExactly("RN03");
		// 2027-07-15 00:30 in Lisbon (WEST, UTC+1) is 2027-07-14 23:30 in UTC: the licence expired the day before
		JsonNode afterMidnight = licenceSlot("""
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2027-07-14T23:30:00Z","end":"2027-07-15T07:30:00Z"}
				""", "C");
		assertThat(violated(afterMidnight, withLicences("[{\"class\":\"C\",\"expiresOn\":\"2027-07-14\"}]")))
				.containsExactly("RN03");
		assertThat(violated(afterMidnight, withLicences("[{\"class\":\"C\",\"expiresOn\":\"2027-07-15\"}]"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-161-04 a member with only CE recorded breaks RN03 on a slot that needs class C: no class is inferred")
	void onlyCeRecorded() {
		JsonNode slot = licenceSlot(SATURDAY_MORNING, "C");
		assertThat(violated(slot, withLicences("[{\"class\":\"CE\",\"expiresOn\":\"2030-01-01\"}]"))).containsExactly("RN03");
		assertThat(violated(slot, withLicences("""
				[{"class":"C","expiresOn":"2030-01-01"},{"class":"CE","expiresOn":"2030-01-01"}]
				"""))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-161-05 on a slot with no required licence, licences are not checked")
	void aSlotWithoutLicenceDoesNotCheckLicences() {
		assertThat(violated(slot(), candidate(true, "[]", "[]"))).isEmpty();
		assertThat(violated(slot(), withLicences("[{\"class\":\"B\",\"expiresOn\":\"2020-01-01\"}]"))).isEmpty();
		JsonNode explicitNull = ((ObjectNode) JSON.readTree(SATURDAY_MORNING)).putNull("requiredLicenceClass");
		assertThat(violated(explicitNull, withLicences("[]"))).isEmpty();
	}

	@Test
	@DisplayName("An older message with only licenceClasses, with no dates, is checked by class alone")
	void anOlderMessageIsCheckedByClass() {
		JsonNode slot = licenceSlot(SATURDAY_MORNING, "C");
		assertThat(violated(slot, withLicenceClasses("[\"B\",\"C\"]"))).isEmpty();
		assertThat(violated(slot, withLicenceClasses("[\"B\",\"CE\"]"))).containsExactly("RN03");
	}

	@Test
	@DisplayName("A licence expiry that is not a date is a malformed event")
	void anUnreadableLicenceExpiryIsMalformed() {
		JsonNode slot = licenceSlot(SATURDAY_MORNING, "C");
		JsonNode candidate = withLicences("[{\"class\":\"C\",\"expiresOn\":\"soon\"}]");
		assertThatThrownBy(() -> violated(slot, candidate)).isInstanceOf(MalformedEventException.class);
	}

	@Test
	@DisplayName("TC-SCRUM-161-06 a member within the age limit is ELIGIBLE; one past it breaks RN08")
	void theAgeLimit() {
		assertThat(violated(slot(), candidate(true, "[]", "[]"))).isEmpty();
		JsonNode pastIt = ((ObjectNode) candidate(true, "[]", "[]")).put("withinAgeLimit", false);
		assertThat(violated(slot(), pastIt)).containsExactly("RN08");
		assertThat(EligibilityRules.result(violated(slot(), pastIt))).isEqualTo("INELIGIBLE");
	}

	@Test
	@DisplayName("RN03 and RN08 are listed in rule order with the others")
	void rn03AndRn08InRuleOrder() {
		String busy = """
				[{"start":"2026-12-05T12:00:00Z","end":"2026-12-05T13:00:00Z"},
				 {"start":"2026-12-01T00:00:00Z","end":"2026-12-02T00:00:00Z"}]
				""";
		JsonNode slot = ((ObjectNode) tasSlot(SATURDAY_MORNING)).put("requiredLicenceClass", "C");
		JsonNode candidate = ((ObjectNode) candidate(false, busy, busy)).put("withinAgeLimit", false);
		assertThat(violated(slot, candidate)).containsExactly("RN01", "RN02", "RN03", "RN05", "RN06", "RN08", "RN12");
	}

	@ParameterizedTest(name = "{0}: rest of {5} min after {3} to {4}")
	@CsvSource({
			// TC-SCRUM-160-01 to -03: under 12 h, 11 h for both service types
			"PROFESSIONAL, DAY, true, 2026-12-01T08:00:00Z, 2026-12-01T19:59:00Z, 660",
			"VOLUNTEER, NIGHT, true, 2026-12-01T20:00:00Z, 2026-12-02T04:00:00Z, 720",
			"VOLUNTEER, NIGHT, true, 2026-12-01T20:00:00Z, 2026-12-02T04:00:00Z, 660",
			"VOLUNTEER, NIGHT, false, 2026-12-01T20:00:00Z, 2026-12-02T04:00:00Z, 600",
			"VOLUNTEER, NIGHT, false, 2026-12-01T20:00:00Z, 2026-12-02T04:00:00Z, 659",
			"PROFESSIONAL, DAY, false, 2026-12-01T08:00:00Z, 2026-12-01T16:00:00Z, 659",
			// TC-SCRUM-160-04: the long shifts of professionals
			"PROFESSIONAL, DAY, true, 2026-12-01T08:00:00Z, 2026-12-01T20:00:00Z, 1440",
			"PROFESSIONAL, DAY, false, 2026-12-01T08:00:00Z, 2026-12-01T20:00:00Z, 1439",
			"PROFESSIONAL, NIGHT, true, 2026-12-01T20:00:00Z, 2026-12-02T08:00:00Z, 2880",
			"PROFESSIONAL, NIGHT, false, 2026-12-01T20:00:00Z, 2026-12-02T08:00:00Z, 2879",
			"PROFESSIONAL, DAY, true, 2026-12-01T08:00:00Z, 2026-12-01T23:00:00Z, 1440",
			"PROFESSIONAL, NIGHT, false, 2026-12-01T18:00:00Z, 2026-12-02T10:00:00Z, 2879",
			"PROFESSIONAL, DAY, true, 2026-12-01T08:00:00Z, 2026-12-02T08:00:00Z, 4320",
			"PROFESSIONAL, DAY, false, 2026-12-01T08:00:00Z, 2026-12-02T08:00:00Z, 4319",
			// An older message has no period: the rest of a night shift
			"PROFESSIONAL, , true, 2026-12-01T08:00:00Z, 2026-12-01T20:00:00Z, 2880",
			"PROFESSIONAL, , false, 2026-12-01T08:00:00Z, 2026-12-01T20:00:00Z, 2879" })
	@DisplayName("TC-SCRUM-160-01 to -04 the earlier shift decides the rest, whichever of the two is the slot (RN07)")
	void theRestOwedAfterTheEarlierShift(String serviceType, String period, boolean enough, Instant start, Instant end,
			long restMinutes) {
		String earlier = shift(start, end, period);
		Instant next = end.plus(Duration.ofMinutes(restMinutes));
		String later = shift(next, next.plus(Duration.ofHours(4)), "DAY");

		List<String> expected = enough ? List.of() : List.of("RN07");
		assertThat(violated(JSON.readTree(later), member(serviceType, "[" + earlier + "]"))).isEqualTo(expected);
		assertThat(violated(JSON.readTree(earlier), member(serviceType, "[" + later + "]"))).isEqualTo(expected);
	}

	@Test
	@DisplayName("TC-SCRUM-160-05 the rest is in real hours when the clocks change")
	void theRestWhenTheClocksChange() {
		// Spring: 22:00 to 09:00 in Lisbon is 11 h on the clock and 10 h of rest
		JsonNode spring = JSON.readTree(shift(Instant.parse("2027-03-28T08:00:00Z"), Instant.parse("2027-03-28T12:00:00Z"), "DAY"));
		String beforeSpring = shift(Instant.parse("2027-03-27T14:00:00Z"), Instant.parse("2027-03-27T22:00:00Z"), "DAY");
		assertThat(violated(spring, member("VOLUNTEER", "[" + beforeSpring + "]"))).containsExactly("RN07");

		// Autumn: 23:00 to 09:00 in Lisbon is 10 h on the clock and 11 h of rest
		JsonNode autumn = JSON.readTree(shift(Instant.parse("2027-10-31T09:00:00Z"), Instant.parse("2027-10-31T13:00:00Z"), "DAY"));
		String beforeAutumn = shift(Instant.parse("2027-10-30T14:00:00Z"), Instant.parse("2027-10-30T22:00:00Z"), "DAY");
		assertThat(violated(autumn, member("VOLUNTEER", "[" + beforeAutumn + "]"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-160-05 a night shift of 20:00 to 08:00 that loses an hour to the clocks is 11 h, so 11 h of rest are enough")
	void aNightShiftShortenedByTheClocks() {
		String night = shift(Instant.parse("2027-03-27T20:00:00Z"), Instant.parse("2027-03-28T07:00:00Z"), "NIGHT");
		JsonNode evening = JSON.readTree(shift(Instant.parse("2027-03-28T18:00:00Z"), Instant.parse("2027-03-28T22:00:00Z"), "DAY"));
		assertThat(violated(evening, member("PROFESSIONAL", "[" + night + "]"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-160-10 a changed rest is used with no code change")
	void aChangedRestIsUsed() {
		String earlier = shift(Instant.parse("2026-12-04T10:00:00Z"), Instant.parse("2026-12-04T18:30:00Z"), "DAY");
		JsonNode volunteer = member("VOLUNTEER", "[" + earlier + "]");
		assertThat(violated(slot(), volunteer)).isEmpty();
		assertThat(EligibilityRules.violated(slot(), volunteer, restsOf(12, 11))).containsExactly("RN07");
	}

	@Test
	@DisplayName("TC-SCRUM-203-02 after a shift under 12 h, volunteers and professionals each have their own rest")
	void volunteersAndProfessionalsHaveTheirOwnRest() {
		String earlier = "[" + shift(Instant.parse("2026-12-04T10:00:00Z"), Instant.parse("2026-12-04T18:30:00Z"), "DAY") + "]";
		JsonNode volunteer = member("VOLUNTEER", earlier);
		JsonNode professional = member("PROFESSIONAL", earlier);
		assertThat(EligibilityRules.violated(slot(), professional, restsOf(12, 11))).isEmpty();
		assertThat(EligibilityRules.violated(slot(), professional, restsOf(11, 12))).containsExactly("RN07");
		assertThat(EligibilityRules.violated(slot(), volunteer, restsOf(11, 12))).isEmpty();
	}

	private static RuleLimits restsOf(int volunteers, int professionalsAfterAShortShift) {
		return new RuleLimits(LIMITS, new MinimumRest(Duration.ofHours(volunteers),
				Duration.ofHours(professionalsAfterAShortShift), REST.afterDayShift(), REST.afterNightShift(),
				REST.afterFullDayShift()), VOLUNTEER_SHIFT);
	}

	@ParameterizedTest(name = "{0}, {1}: a shift on {2} and one on {3}: {4}")
	@CsvSource({
			// TC-SCRUM-179-01 and -02: the next night, one free night between, and a professional
			"VOLUNTEER, NIGHT, 2026-12-01T22:00:00Z, 2026-12-02T22:00:00Z, RN13",
			"VOLUNTEER, NIGHT, 2026-12-01T22:00:00Z, 2026-12-03T22:00:00Z, ",
			"PROFESSIONAL, NIGHT, 2026-12-01T22:00:00Z, 2026-12-02T22:00:00Z, ",
			// Only shifts known to be at night count
			"VOLUNTEER, DAY, 2026-12-01T22:00:00Z, 2026-12-02T22:00:00Z, ",
			"VOLUNTEER, , 2026-12-01T22:00:00Z, 2026-12-02T22:00:00Z, ",
			// One that starts before 08:00 is of the night before: 02:00 on the 3rd is the night of the 2nd
			"VOLUNTEER, NIGHT, 2026-12-01T22:00:00Z, 2026-12-03T02:00:00Z, RN13",
			"VOLUNTEER, NIGHT, 2026-12-01T22:00:00Z, 2026-12-04T02:00:00Z, ",
			"VOLUNTEER, NIGHT, 2026-12-01T22:00:00Z, 2026-12-03T07:59:00Z, RN13",
			"VOLUNTEER, NIGHT, 2026-12-01T22:00:00Z, 2026-12-03T08:00:00Z, ",
			// The same night, with enough rest between them
			"VOLUNTEER, NIGHT, 2026-12-01T10:00:00Z, 2026-12-02T03:00:00Z, ",
			// In summer the hour is the one in Lisbon: 07:30 UTC is 08:30, already the next night
			"VOLUNTEER, NIGHT, 2027-07-13T21:00:00Z, 2027-07-15T06:30:00Z, RN13",
			"VOLUNTEER, NIGHT, 2027-07-13T21:00:00Z, 2027-07-15T07:30:00Z, " })
	@DisplayName("TC-SCRUM-179-01, -02 a volunteer is not on two nights in a row, whichever of the two is the slot (RN13)")
	void twoNightsInARow(String serviceType, String period, Instant first, Instant second, String expected) {
		String one = shift(first, first.plus(Duration.ofHours(4)), "NIGHT");
		String other = shift(second, second.plus(Duration.ofHours(4)), period);

		List<String> codes = expected == null ? List.of() : List.of(expected);
		assertThat(violated(JSON.readTree(other), member(serviceType, "[" + one + "]"))).isEqualTo(codes);
		assertThat(violated(JSON.readTree(one), member(serviceType, "[" + other + "]"))).isEqualTo(codes);
	}

	@ParameterizedTest(name = "{0}, {1} to {2}: {3}")
	@CsvSource({
			"VOLUNTEER, 2026-12-01T08:00:00Z, 2026-12-01T16:00:00Z, ",
			"VOLUNTEER, 2026-12-01T08:00:00Z, 2026-12-02T08:00:00Z, RN14",
			"VOLUNTEER, 2026-12-01T08:00:00Z, 2026-12-01T19:59:00Z, ",
			"VOLUNTEER, 2026-12-01T08:00:00Z, 2026-12-01T20:00:00Z, RN14",
			"PROFESSIONAL, 2026-12-01T08:00:00Z, 2026-12-01T20:00:00Z, ",
			// The clocks go back: 21:00 to 08:00 in Lisbon is 11 h on the clock and 12 h of service
			"VOLUNTEER, 2027-10-30T20:00:00Z, 2027-10-31T08:00:00Z, RN14",
			// They go forward: 21:00 to 09:00 is 12 h on the clock and 11 h of service
			"VOLUNTEER, 2027-03-27T21:00:00Z, 2027-03-28T08:00:00Z, " })
	@DisplayName("TC-SCRUM-179-03, -04 a volunteer's shift is under 12 h, in real hours (RN14)")
	void aVolunteersShiftIsUnderTheLimit(String serviceType, Instant start, Instant end, String expected) {
		assertThat(violated(JSON.readTree(shift(start, end, "DAY")), member(serviceType, "[]")))
				.isEqualTo(expected == null ? List.of() : List.of(expected));
	}

	@Test
	@DisplayName("RN14 checks only the slot: a volunteer already on a 12 h shift is ELIGIBLE for a short one")
	void anotherLongShiftIsNotJudged() {
		String monday = shift(Instant.parse("2026-11-30T08:00:00Z"), Instant.parse("2026-11-30T20:00:00Z"), "DAY");
		assertThat(violated(slot(), member("VOLUNTEER", "[" + monday + "]"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-179-04 a changed limit on a volunteer's shift is used with no code change")
	void aChangedVolunteerShiftLimitIsUsed() {
		JsonNode volunteer = member("VOLUNTEER", "[]");
		assertThat(violated(slot(), volunteer)).isEmpty();
		RuleLimits eight = new RuleLimits(LIMITS, REST, new VolunteerShift(Duration.ofHours(8)));
		assertThat(EligibilityRules.violated(slot(), volunteer, eight))
				.containsExactly("RN14");
	}

	@Test
	@DisplayName("RN13 and RN14 are listed last, in rule order with the others")
	void rn13AndRn14InRuleOrder() {
		// A 14 h night, the night after one of 11 h: 10 h of rest and 25 h in the week
		JsonNode slot = JSON.readTree(shift(Instant.parse("2026-12-02T18:00:00Z"), Instant.parse("2026-12-03T08:00:00Z"), "NIGHT"));
		String nightBefore = shift(Instant.parse("2026-12-01T21:00:00Z"), Instant.parse("2026-12-02T08:00:00Z"), "NIGHT");
		assertThat(violated(slot, member("VOLUNTEER", "[" + nightBefore + "]")))
				.containsExactly("RN07", "RN12", "RN13", "RN14");
	}

	@Test
	@DisplayName("A period that is neither DAY nor NIGHT is a malformed event")
	void anUnknownPeriodIsMalformed() {
		JsonNode slot = ((ObjectNode) slot()).put("period", "EVENING");
		JsonNode candidate = member("VOLUNTEER", "[]");
		assertThatThrownBy(() -> violated(slot, candidate)).isInstanceOf(MalformedEventException.class);
	}

	// A shift as the slot or one of the other assignments; no period when it is null
	private static String shift(Instant start, Instant end, String period) {
		return "{\"start\":\"%s\",\"end\":\"%s\"%s}".formatted(start, end,
				period == null ? "" : ",\"period\":\"" + period + "\"");
	}

	private static List<String> violated(JsonNode slot, JsonNode candidate) {
		return EligibilityRules.violated(slot, candidate, new RuleLimits(LIMITS, REST, VOLUNTEER_SHIFT));
	}

	// 40 h a week for professionals and the given hours for volunteers
	private static HourLimits limits(int volunteerWeeklyHours) {
		return new HourLimits(
				new HourLimits.ByServiceType(Duration.ofHours(40), Duration.ofHours(volunteerWeeklyHours)),
				new HourLimits.ByServiceType(Duration.ofHours(10), Duration.ofHours(8)));
	}

	// A free member on the active roster with the given service type and other shifts
	private static JsonNode member(String serviceType, String otherAssignments) {
		return JSON.readTree("""
				{"memberId":"00000000-0000-4000-8000-000000000001","serviceType":"%s","inActiveRoster":true,"withinAgeLimit":true,
				 "certifications":[],"licenceClasses":[],"unavailabilities":[],"otherAssignments":%s}
				""".formatted(serviceType, otherAssignments));
	}

	private static JsonNode slot() {
		return JSON.readTree(SATURDAY_MORNING);
	}

	// The slot, requiring TAS
	private static JsonNode tasSlot(String slot) {
		return ((ObjectNode) JSON.readTree(slot)).put("requiredCertification", "TAS");
	}

	// The slot, needing a driver with a licence of the class
	private static JsonNode licenceSlot(String slot, String licenceClass) {
		return ((ObjectNode) JSON.readTree(slot)).put("requiredLicenceClass", licenceClass);
	}

	// A free member on the active roster, with the given licences and their expiry dates
	private static JsonNode withLicences(String licences) {
		return ((ObjectNode) candidate(true, "[]", "[]")).set("licences", JSON.readTree(licences));
	}

	// As an older message sends it: the classes, with no dates
	private static JsonNode withLicenceClasses(String classes) {
		return ((ObjectNode) candidate(true, "[]", "[]")).set("licenceClasses", JSON.readTree(classes));
	}

	// A free member on the active roster, with a TAS until the given day
	private static JsonNode withTas(String expiresOn) {
		return withCertifications("[{\"type\":\"TAS\",\"expiresOn\":\"%s\"}]".formatted(expiresOn));
	}

	private static JsonNode withCertifications(String certifications) {
		return JSON.readTree("""
				{"memberId":"00000000-0000-4000-8000-000000000001","serviceType":"VOLUNTEER","inActiveRoster":true,"withinAgeLimit":true,
				 "certifications":%s,"licenceClasses":[],"unavailabilities":[],"otherAssignments":[]}
				""".formatted(certifications));
	}

	private static JsonNode candidate(boolean inActiveRoster, String unavailabilities, String otherAssignments) {
		return JSON.readTree("""
				{"memberId":"00000000-0000-4000-8000-000000000001","serviceType":"VOLUNTEER","inActiveRoster":%s,"withinAgeLimit":true,
				 "certifications":[],"licenceClasses":[],"unavailabilities":%s,"otherAssignments":%s}
				""".formatted(inActiveRoster, unavailabilities, otherAssignments));
	}
}
