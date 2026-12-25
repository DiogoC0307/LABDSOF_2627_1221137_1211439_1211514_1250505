package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class OtherShiftsWindowTest {

	@Test
	@DisplayName("A Thursday slot asks for the member's shifts from Monday 00:00 to the next Monday 00:00 in Lisbon (RN12)")
	void theWholeWeekOfTheSlot() {
		// Winter: Lisbon is UTC
		assertThat(OtherShiftsWindow.from(Instant.parse("2026-12-03T06:00:00Z")))
				.isEqualTo(Instant.parse("2026-11-30T00:00:00Z"));
		assertThat(OtherShiftsWindow.to(Instant.parse("2026-12-03T14:00:00Z")))
				.isEqualTo(Instant.parse("2026-12-07T00:00:00Z"));
	}

	@Test
	@DisplayName("Near a week's edge, 3 days either side of the slot are still asked for: the longest rest (RN07)")
	void threeDaysEitherSideAtTheEdges() {
		// Monday 02:00 to 10:00: 3 days before is Friday, in the week before
		assertThat(OtherShiftsWindow.from(Instant.parse("2026-11-30T02:00:00Z")))
				.isEqualTo(Instant.parse("2026-11-27T02:00:00Z"));
		// Sunday 14:00 to 22:00: 3 days after is Wednesday 22:00
		assertThat(OtherShiftsWindow.to(Instant.parse("2026-12-06T22:00:00Z")))
				.isEqualTo(Instant.parse("2026-12-09T22:00:00Z"));
	}

	@Test
	@DisplayName("A slot from Sunday night to Monday morning asks for both weeks it touches")
	void aSlotAcrossTwoWeeks() {
		assertThat(OtherShiftsWindow.from(Instant.parse("2026-12-06T20:00:00Z")))
				.isEqualTo(Instant.parse("2026-11-30T00:00:00Z"));
		assertThat(OtherShiftsWindow.to(Instant.parse("2026-12-07T08:00:00Z")))
				.isEqualTo(Instant.parse("2026-12-14T00:00:00Z"));
	}

	@Test
	@DisplayName("In summer the week starts at Monday 00:00 Lisbon time, which is Sunday 23:00 UTC")
	void theWeekIsTheOneInLisbon() {
		assertThat(OtherShiftsWindow.from(Instant.parse("2027-07-17T06:00:00Z")))
				.isEqualTo(Instant.parse("2027-07-11T23:00:00Z"));
	}

	@Test
	@DisplayName("RN07 has its own sentence (RF22, SCRUM-160)")
	void rn07Reason() {
		assertThat(RuleReasons.text(List.of("RN07"))).isEqualTo("Not enough rest between this shift and another one.");
	}

	@Test
	@DisplayName("RN12 has its own sentence (RF22)")
	void rn12Reason() {
		assertThat(RuleReasons.text(List.of("RN12"))).isEqualTo("Over the weekly hours limit with this shift.");
	}

	@Test
	@DisplayName("RN13 and RN14 have their own sentences (RF22, SCRUM-179)")
	void volunteerReasons() {
		assertThat(RuleReasons.text(List.of("RN13", "RN14")))
				.isEqualTo("On a night shift the night before or after. Shift too long for a volunteer.");
	}
}
