package pt.isep.escala.escalaapi.piquete;

import java.time.Duration;
import java.time.Instant;

/**
 * How long before a shift a member may still ask to swap it (SCRUM-68 AC3). Set per corps in
 * {@code escala.swap.minimum-notice}; there is one corps per installation. A shift that starts in less than this time
 * cannot be swapped: the member uses "I can't come" (UJ6).
 */
record SwapNotice(Duration minimum) {

	/** True when the shift starts strictly before {@code now + minimum}. Exactly the minimum is still in time. */
	boolean tooSoon(Instant shiftStartsAt, Instant now) {
		return shiftStartsAt.isBefore(now.plus(minimum));
	}

	/** The sentence the app shows. The length is the corps setting, "2 hours" by default. */
	String tooSoonMessage() {
		return "This shift starts in less than %s. Use \"I can't come\" instead.".formatted(label());
	}

	RefusalDetail tooSoonDetail() {
		return RefusalDetail.tooSoon(minimum);
	}

	private String label() {
		long hours = minimum.toHours();
		if (hours >= 1 && minimum.equals(Duration.ofHours(hours))) {
			return hours == 1 ? "1 hour" : hours + " hours";
		}
		long minutes = minimum.toMinutes();
		return minutes == 1 ? "1 minute" : minutes + " minutes";
	}
}
