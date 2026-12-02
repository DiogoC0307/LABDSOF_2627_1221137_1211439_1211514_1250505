package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class OtherShiftsWindowTest {

	@Test
	@DisplayName("A Saturday slot asks for the member's shifts from Monday 00:00 to the next Monday 00:00 in Lisbon (RN12)")
	void theWholeWeekOfTheSlot() {
		// Winter: Lisbon is UTC
		assertThat(OtherShiftsWindow.from(Instant.parse("2026-12-05T06:00:00Z")))
				.isEqualTo(Instant.parse("2026-11-30T00:00:00Z"));
		assertThat(OtherShiftsWindow.to(Instant.parse("2026-12-05T14:00:00Z")))
				.isEqualTo(Instant.parse("2026-12-07T00:00:00Z"));
	}

	@Test
	@DisplayName("Near a week's edge, a day either side of the slot is still asked for (RN05)")
	void aDayEitherSideAtTheEdges() {
		// Monday 02:00 to 10:00: a day before is Sunday, in the week before
		assertThat(OtherShiftsWindow.from(Instant.parse("2026-11-30T02:00:00Z")))
				.isEqualTo(Instant.parse("2026-11-29T02:00:00Z"));
		// Sunday 14:00 to 22:00: a day after is Monday 22:00
		assertThat(OtherShiftsWindow.to(Instant.parse("2026-12-06T22:00:00Z")))
				.isEqualTo(Instant.parse("2026-12-07T22:00:00Z"));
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
	@DisplayName("RN12 has its own sentence (RF22)")
	void rn12Reason() {
		assertThat(RuleReasons.text(List.of("RN12"))).isEqualTo("Over the weekly hours limit with this shift.");
	}
}
