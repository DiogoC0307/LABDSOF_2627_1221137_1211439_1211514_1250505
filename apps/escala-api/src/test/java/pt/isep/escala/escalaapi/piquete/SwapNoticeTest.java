package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** The corps notice before a shift, inside which a swap is refused (SCRUM-68 AC3). */
class SwapNoticeTest {

	private static final Instant NOW = Instant.parse("2026-12-05T18:00:00Z");

	@Test
	@DisplayName("TC-SCRUM-68-03 exactly 2 h before the shift is still in time; one nanosecond less is too soon")
	void boundary() {
		SwapNotice notice = new SwapNotice(Duration.ofHours(2));
		assertThat(notice.tooSoon(NOW.plus(Duration.ofHours(2)), NOW)).isFalse();
		assertThat(notice.tooSoon(NOW.plus(Duration.ofHours(2)).minusNanos(1), NOW)).isTrue();
		assertThat(notice.tooSoonMessage()).isEqualTo("This shift starts in less than 2 hours. Use \"I can't come\" instead.");
	}

	@Test
	@DisplayName("TC-SCRUM-68-03 the notice is the corps setting")
	void configurable() {
		SwapNotice notice = new SwapNotice(Duration.ofMinutes(30));
		assertThat(notice.tooSoon(NOW.plus(Duration.ofMinutes(30)), NOW)).isFalse();
		assertThat(notice.tooSoon(NOW.plus(Duration.ofMinutes(29)), NOW)).isTrue();
		assertThat(notice.tooSoonMessage()).isEqualTo("This shift starts in less than 30 minutes. Use \"I can't come\" instead.");
	}

	@Test
	@DisplayName("one hour and one minute are named in the singular")
	void singularUnits() {
		assertThat(new SwapNotice(Duration.ofHours(1)).tooSoonMessage())
				.isEqualTo("This shift starts in less than 1 hour. Use \"I can't come\" instead.");
		assertThat(new SwapNotice(Duration.ofMinutes(1)).tooSoonMessage())
				.isEqualTo("This shift starts in less than 1 minute. Use \"I can't come\" instead.");
	}
}
