package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** What the supervisor may do with a member who was checked (SCRUM-86), and how long the alert waits. */
class DirectCheckTest {

	private static final Instant NOW = Instant.parse("2026-12-05T10:00:00Z");

	private static DirectCheck.Result answered(List<String> violated, List<String> overridable) {
		DirectCheck check = new DirectCheck(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), NOW);
		assertThat(check.getResult()).isEqualTo(DirectCheck.Result.PENDING);
		check.evaluated(violated.isEmpty() ? "ELIGIBLE" : "INELIGIBLE", violated, overridable, "REGRAS_V7", NOW);
		return check.getResult();
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = { "RN01", "RN02", "RN03", "RN05", "RN07", "RN08", "RN13", "RN14" })
	@DisplayName("TC-SCRUM-86-05 a rule that can't be overridden refuses the member, alone or with one that can")
	void anotherRuleRefuses(String rule) {
		assertThat(answered(List.of(rule), List.of())).isEqualTo(DirectCheck.Result.INELIGIBLE);
		assertThat(answered(List.of("RN06", rule), List.of("RN06"))).isEqualTo(DirectCheck.Result.INELIGIBLE);
		assertThat(answered(List.of(rule, "RN12"), List.of())).isEqualTo(DirectCheck.Result.INELIGIBLE);
	}

	@Test
	@DisplayName("TC-SCRUM-86-03 only what the worker says can be overridden is offered to the supervisor")
	void onlyWhatTheWorkerSays() {
		assertThat(answered(List.of(), List.of())).isEqualTo(DirectCheck.Result.ELIGIBLE);
		assertThat(answered(List.of("RN06", "RN12"), List.of("RN06", "RN12"))).isEqualTo(DirectCheck.Result.OVERRIDABLE);
		// Over the extra-hour limit too, or an answer of an engine from before REGRAS_V7
		assertThat(answered(List.of("RN12"), List.of())).isEqualTo(DirectCheck.Result.INELIGIBLE);
	}

	@ParameterizedTest(name = "a wait of {0} min on a request opened {1} min before nobody was left alerts after {2} min")
	@CsvSource({ "0, 0, 0", "15, 0, 15", "120, 0, 30", "20, 25, 5" })
	@DisplayName("TC-SCRUM-86-01 the alert waits what the corps set, never past the deadline of a cover nobody accepts")
	void theWaitNeverPassesTheDeadline(long wait, long before, long expected) {
		CoverDeadline deadline = new CoverDeadline(Duration.ofMinutes(30), Duration.ofHours(2));

		Instant alert = deadline.ofNobodyLeft(NOW, Duration.ofMinutes(wait), NOW.minus(Duration.ofMinutes(before)),
				NOW.plus(Duration.ofDays(2)));

		assertThat(alert).isEqualTo(NOW.plus(Duration.ofMinutes(expected)));
	}
}
