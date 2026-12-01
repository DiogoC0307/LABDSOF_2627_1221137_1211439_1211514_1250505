package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Queues the two eligibility checks of a swap and records the worker's answers (SCRUM-79). */
interface SwapChecks {

	void request(SwapRequest request, Assignment requesterShift, Assignment colleagueShift);

	/**
	 * The worker's answer for one side of a swap. True when {@code checkId} is a swap check, including an outdated
	 * answer that is ignored. False when it is some other evaluation.
	 */
	boolean onEvaluated(UUID checkId, String result, List<String> violatedRules, String engineVersion, Instant occurredAt,
			UUID eventId);
}
