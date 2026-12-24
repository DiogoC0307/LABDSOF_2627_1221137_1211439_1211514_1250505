package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Queues the two eligibility checks of a swap and records the worker's answers (SCRUM-79). */
interface SwapChecks {

	/**
	 * Asks the worker about each member for the shift they would take. A check already asked with the same facts is
	 * kept; one asked before the member or the shift changed is dropped and asked again (SCRUM-187).
	 */
	void request(SwapRequest request, Assignment requesterShift, Assignment colleagueShift);

	/**
	 * Asks again for each check the worker failed to answer. It keeps its id and the time it failed, so the old answer,
	 * if it comes again, is still ignored.
	 */
	void retryFailed(SwapRequest request, Assignment requesterShift, Assignment colleagueShift);

	/**
	 * The worker's answer for one side of a swap. True when {@code checkId} is a swap check, including an outdated
	 * answer that is ignored. False when it is some other evaluation.
	 */
	boolean onEvaluated(UUID checkId, String result, List<String> violatedRules, String engineVersion, Instant occurredAt,
			UUID eventId);
}
