package pt.isep.escala.escalaapi.piquete;

import java.time.Duration;
import java.time.Instant;

/**
 * When the supervisor is alerted that nobody accepted a cover request (SCRUM-72 AC4): a while after the request, or a
 * while before the shift, whichever comes first. Both are set per corps, in {@code escala.cover.*}; there is one corps
 * per installation.
 */
record CoverDeadline(Duration afterRequest, Duration beforeShift) {

	Instant of(Instant openedAt, Instant shiftStartsAt) {
		Instant late = openedAt.plus(afterRequest);
		Instant soon = shiftStartsAt.minus(beforeShift);
		return late.isBefore(soon) ? late : soon;
	}

	/** When nobody is left to ask (SCRUM-86): after the corps' wait, and never later than for a request nobody accepts. */
	Instant ofNobodyLeft(Instant since, Duration wait, Instant openedAt, Instant shiftStartsAt) {
		Instant waited = since.plus(wait);
		Instant latest = of(openedAt, shiftStartsAt);
		return waited.isBefore(latest) ? waited : latest;
	}

	boolean hasPassed(Instant openedAt, Instant shiftStartsAt, Instant now) {
		return !now.isBefore(of(openedAt, shiftStartsAt));
	}
}
