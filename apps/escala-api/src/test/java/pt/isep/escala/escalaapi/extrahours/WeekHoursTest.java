package pt.isep.escala.escalaapi.extrahours;

import static java.util.Map.entry;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Extra hours by week, Monday to Sunday in Lisbon, in real hours (SCRUM-84, ADR 0012, ADR 0022). */
class WeekHoursTest {

	@Test
	@DisplayName("TC-SCRUM-84-02 time inside one week counts in that week")
	void oneWeek() {
		assertThat(WeekHours.split(Instant.parse("2026-12-09T08:00:00Z"), Instant.parse("2026-12-09T10:30:00Z")))
				.containsExactly(entry(LocalDate.of(2026, 12, 7), 150L));
	}

	@Test
	@DisplayName("TC-SCRUM-84-02 time across Monday 00:00 is split; ending exactly then stays in the week before")
	void acrossMonday() {
		assertThat(WeekHours.split(Instant.parse("2026-12-06T22:00:00Z"), Instant.parse("2026-12-07T01:00:00Z")))
				.containsExactly(entry(LocalDate.of(2026, 11, 30), 120L),
						entry(LocalDate.of(2026, 12, 7), 60L));
		assertThat(WeekHours.split(Instant.parse("2026-12-06T22:00:00Z"), Instant.parse("2026-12-07T00:00:00Z")))
				.containsExactly(entry(LocalDate.of(2026, 11, 30), 120L));
	}

	@Test
	@DisplayName("TC-SCRUM-84-02 in summer Monday starts at 23:00 UTC on Sunday")
	void summer() {
		assertThat(WeekHours.split(Instant.parse("2026-07-05T22:00:00Z"), Instant.parse("2026-07-06T00:00:00Z")))
				.containsExactly(entry(LocalDate.of(2026, 6, 29), 60L),
						entry(LocalDate.of(2026, 7, 6), 60L));
	}

	@Test
	@DisplayName("TC-SCRUM-84-02 the nights the clock changes count the hours they lasted")
	void clockChanges() {
		// Saturday 20:00 to Sunday 08:00 on the Lisbon clock: 11 h in March, 13 h in October
		assertThat(WeekHours.split(Instant.parse("2026-03-28T20:00:00Z"), Instant.parse("2026-03-29T07:00:00Z")).values())
				.containsExactly(11 * 60L);
		assertThat(WeekHours.split(Instant.parse("2026-10-24T19:00:00Z"), Instant.parse("2026-10-25T08:00:00Z")).values())
				.containsExactly(13 * 60L);
	}
}
