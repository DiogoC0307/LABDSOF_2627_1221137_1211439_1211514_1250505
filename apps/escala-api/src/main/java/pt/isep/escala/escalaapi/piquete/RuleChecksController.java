package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * The eligibility checks behind a swap or a cover request, so the supervisor can explain later why each was accepted
 * or refused (SCRUM-80, RF23): for each member checked, the result, the codes of the rules broken and the version of
 * the rules that gave them. Supervisor only (SecurityConfig).
 */
@RestController
class RuleChecksController {

	private final SwapRequestRepository swaps;
	private final SwapCheckRepository swapChecks;
	private final CoverRequestRepository covers;
	private final CoverOfferRepository offers;

	RuleChecksController(SwapRequestRepository swaps, SwapCheckRepository swapChecks, CoverRequestRepository covers,
			CoverOfferRepository offers) {
		this.swaps = swaps;
		this.swapChecks = swapChecks;
		this.covers = covers;
		this.offers = offers;
	}

	/**
	 * Empty when neither member was checked for the other's shift: the colleague has not accepted yet, or the swap was
	 * applied with the evaluations the two shifts already had (SwapRequestService.accept, SCRUM-79).
	 */
	@GetMapping("/api/v1/swaps/{id}/checks")
	List<RuleCheck> ofSwap(@PathVariable UUID id) {
		if (!swaps.existsById(id)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		return swapChecks.findBySwapRequestId(id).stream()
				.map(check -> RuleCheck.of(check.getMemberId(), check.getEvaluationState().name(), check.getResult(),
						check.rules(), check.getEngineVersion(), check.getEvaluatedAt()))
				.toList();
	}

	/** One per member with the function of the open slot; empty when there was nobody to check. */
	@GetMapping("/api/v1/cover-requests/{id}/checks")
	List<RuleCheck> ofCover(@PathVariable UUID id) {
		if (!covers.existsById(id)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		return offers.findByCoverRequestId(id).stream()
				.map(offer -> RuleCheck.of(offer.getMemberId(), offer.getEvaluationState().name(), offer.getResult(),
						offer.getViolatedRules(), offer.getEngineVersion(), offer.getEvaluatedAt()))
				.toList();
	}

	/** Without rules, version nor time while PENDING; NOT_CHECKED has only the time: no rule ran (RF24). */
	record RuleCheck(UUID memberId, String result, List<String> rules, String engineVersion, Instant evaluatedAt) {

		static RuleCheck of(UUID memberId, String state, String result, List<String> rules, String engineVersion,
				Instant evaluatedAt) {
			return switch (state) {
				case "EVALUATED" -> new RuleCheck(memberId, result, rules, engineVersion, evaluatedAt);
				case "FAILED" -> new RuleCheck(memberId, "NOT_CHECKED", List.of(), null, evaluatedAt);
				default -> new RuleCheck(memberId, "PENDING", List.of(), null, null);
			};
		}
	}
}
