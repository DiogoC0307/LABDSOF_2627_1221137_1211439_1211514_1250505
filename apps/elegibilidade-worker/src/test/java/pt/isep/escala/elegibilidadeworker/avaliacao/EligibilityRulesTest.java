package pt.isep.escala.elegibilidadeworker.avaliacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import pt.isep.escala.elegibilidadeworker.messaging.MalformedEventException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

class EligibilityRulesTest {

	private static final ObjectMapper JSON = new ObjectMapper();

	private static final String SATURDAY_MORNING = """
			{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2026-12-05T06:00:00Z","end":"2026-12-05T14:00:00Z"}
			""";

	@Test
	@DisplayName("A free member on the active roster is ELIGIBLE")
	void aFreeActiveMemberIsEligible() {
		assertThat(EligibilityRules.violated(slot(), candidate(true, "[]", "[]"))).isEmpty();
		assertThat(EligibilityRules.result(EligibilityRules.violated(slot(), candidate(true, "[]", "[]"))))
				.isEqualTo("ELIGIBLE");
	}

	@Test
	@DisplayName("TC-SCRUM-65-04 a member who is not on the active roster breaks RN01")
	void notOnTheActiveRoster() {
		assertThat(EligibilityRules.violated(slot(), candidate(false, "[]", "[]"))).containsExactly("RN01");
	}

	@Test
	@DisplayName("TC-SCRUM-65-17 a member on another shift at the same time breaks RN05")
	void anotherShiftAtTheSameTime() {
		String other = "[{\"start\":\"2026-12-05T10:00:00Z\",\"end\":\"2026-12-05T18:00:00Z\"}]";
		assertThat(EligibilityRules.violated(slot(), candidate(true, "[]", other))).containsExactly("RN05");
	}

	@Test
	@DisplayName("TC-SCRUM-65-18 a shift that ends exactly when this one starts is not an overlap")
	void aShiftThatEndsWhenThisOneStarts() {
		String other = "[{\"start\":\"2026-12-04T22:00:00Z\",\"end\":\"2026-12-05T06:00:00Z\"}]";
		assertThat(EligibilityRules.violated(slot(), candidate(true, "[]", other))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-65-19 a night shift from 20:00 to 08:00 overlaps a shift from 06:00 the next morning")
	void aNightShiftOverlapsTheNextMorning() {
		String night = "[{\"start\":\"2026-12-04T20:00:00Z\",\"end\":\"2026-12-05T08:00:00Z\"}]";
		assertThat(EligibilityRules.violated(slot(), candidate(true, "[]", night))).containsExactly("RN05");
	}

	@Test
	@DisplayName("TC-SCRUM-65-02 a member who can't come during the shift breaks RN06")
	void unavailableDuringTheShift() {
		String saturday = "[{\"start\":\"2026-12-05T00:00:00Z\",\"end\":\"2026-12-06T00:00:00Z\"}]";
		assertThat(EligibilityRules.violated(slot(), candidate(true, saturday, "[]"))).containsExactly("RN06");
	}

	@Test
	@DisplayName("TC-SCRUM-65-21 a period that ends exactly when the shift starts is not an overlap")
	void unavailableUntilTheShiftStarts() {
		String night = "[{\"start\":\"2026-12-04T22:00:00Z\",\"end\":\"2026-12-05T06:00:00Z\"}]";
		assertThat(EligibilityRules.violated(slot(), candidate(true, night, "[]"))).isEmpty();
	}

	@Test
	@DisplayName("Every broken rule is listed, in rule order, and the result is INELIGIBLE")
	void everyBrokenRuleIsListed() {
		String period = "[{\"start\":\"2026-12-05T12:00:00Z\",\"end\":\"2026-12-05T13:00:00Z\"}]";
		JsonNode candidate = candidate(false, period, period);
		assertThat(EligibilityRules.violated(slot(), candidate)).containsExactly("RN01", "RN05", "RN06");
		assertThat(EligibilityRules.result(EligibilityRules.violated(slot(), candidate))).isEqualTo("INELIGIBLE");
	}

	@Test
	@DisplayName("TC-SCRUM-168-02 a member whose TAS expired the day before a slot that requires TAS breaks RN02")
	void tasExpiredTheDayBefore() {
		assertThat(EligibilityRules.violated(tasSlot(SATURDAY_MORNING), withTas("2026-12-04"))).containsExactly("RN02");
	}

	@Test
	@DisplayName("TC-SCRUM-168-03 a member whose TAS expires a month after the slot is ELIGIBLE")
	void tasValidForAnotherMonth() {
		assertThat(EligibilityRules.violated(tasSlot(SATURDAY_MORNING), withTas("2027-01-05"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-168-04 a member whose TAS expires on the day the slot starts is ELIGIBLE")
	void tasExpiresOnTheSlotDay() {
		assertThat(EligibilityRules.violated(tasSlot(SATURDAY_MORNING), withTas("2026-12-05"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-168-05 a night slot that starts on the TAS expiry day is ELIGIBLE: the start counts")
	void aNightSlotThatStartsOnTheExpiryDay() {
		String night = """
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2026-12-05T20:00:00Z","end":"2026-12-06T08:00:00Z"}
				""";
		assertThat(EligibilityRules.violated(tasSlot(night), withTas("2026-12-05"))).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-168-06 a slot at 00:30 in Lisbon the day after the expiry, in summer (still the expiry day in UTC), breaks RN02")
	void theDayIsTheOneInLisbon() {
		// 2027-07-15 00:30 in Lisbon (WEST, UTC+1) is 2027-07-14 23:30 in UTC
		String afterMidnight = """
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2027-07-14T23:30:00Z","end":"2027-07-15T07:30:00Z"}
				""";
		assertThat(EligibilityRules.violated(tasSlot(afterMidnight), withTas("2027-07-14"))).containsExactly("RN02");
	}

	@Test
	@DisplayName("A member with no TAS breaks RN02 on a slot that requires TAS, and another certification does not count")
	void noTasIsLikeAnExpiredOne() {
		JsonNode slot = tasSlot(SATURDAY_MORNING);
		assertThat(EligibilityRules.violated(slot, candidate(true, "[]", "[]"))).containsExactly("RN02");
		assertThat(EligibilityRules.violated(slot, withCertifications("[{\"type\":\"TAT\",\"expiresOn\":\"2030-01-01\"}]")))
				.containsExactly("RN02");
	}

	@Test
	@DisplayName("TC-SCRUM-168-08 on a slot that requires no TAS, a member with an expired TAS or none is ELIGIBLE")
	void aSlotWithoutTasDoesNotCheckCertifications() {
		assertThat(EligibilityRules.violated(slot(), withTas("2020-01-01"))).isEmpty();
		assertThat(EligibilityRules.violated(slot(), candidate(true, "[]", "[]"))).isEmpty();
		JsonNode explicitNull = JSON.readTree("""
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2026-12-05T06:00:00Z","end":"2026-12-05T14:00:00Z",
				 "requiredCertification":null,"requiredLicenceClass":null}
				""");
		assertThat(EligibilityRules.violated(explicitNull, withTas("2020-01-01"))).isEmpty();
	}

	@Test
	@DisplayName("RN02 is listed in rule order with the others")
	void rn02InRuleOrder() {
		String period = "[{\"start\":\"2026-12-05T12:00:00Z\",\"end\":\"2026-12-05T13:00:00Z\"}]";
		assertThat(EligibilityRules.violated(tasSlot(SATURDAY_MORNING), candidate(false, period, period)))
				.containsExactly("RN01", "RN02", "RN05", "RN06");
	}

	@Test
	@DisplayName("A certification expiry that is not a date is a malformed event")
	void anUnreadableExpiryIsMalformed() {
		JsonNode slot = tasSlot(SATURDAY_MORNING);
		JsonNode candidate = withTas("soon");
		assertThatThrownBy(() -> EligibilityRules.violated(slot, candidate))
				.isInstanceOf(MalformedEventException.class);
	}

	@Test
	@DisplayName("A period that is not an instant is a malformed event, not a guess")
	void anUnreadablePeriodIsMalformed() {
		String broken = "[{\"start\":\"Saturday\",\"end\":\"2026-12-05T13:00:00Z\"}]";
		JsonNode slot = slot();
		JsonNode candidate = candidate(true, broken, "[]");
		assertThatThrownBy(() -> EligibilityRules.violated(slot, candidate))
				.isInstanceOf(MalformedEventException.class);
	}

	private static JsonNode slot() {
		return JSON.readTree(SATURDAY_MORNING);
	}

	// The slot, requiring TAS
	private static JsonNode tasSlot(String slot) {
		return ((ObjectNode) JSON.readTree(slot)).put("requiredCertification", "TAS");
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
