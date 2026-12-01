package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.List;

/**
 * Whether an assignment may be confirmed, swapped or used to cover (SCRUM-79, RF24). Null means the evaluation is
 * ELIGIBLE and newer than the last change to the slot or the member. Anything else is the sentence to show, and the
 * slot stays as it is.
 */
final class AssignmentBlock {

	static final String CHECK_PENDING = "Check pending";

	static final String OUTDATED = "This check is outdated.";

	private AssignmentBlock() {
	}

	static String refusal(Assignment assignment) {
		return refusal(assignment.getEvaluationState(), assignment.getResult(), assignment.getEvaluatedAt(),
				assignment.getChangedAt(), assignment.getViolatedRules());
	}

	static String refusal(Assignment.EvaluationState state, String result, Instant evaluatedAt, Instant changedAt,
			List<String> rules) {
		if (state == null || state == Assignment.EvaluationState.PENDING) {
			return CHECK_PENDING;
		}
		if (state == Assignment.EvaluationState.FAILED || Assignment.INELIGIBLE.equals(result)) {
			return RuleReasons.text(rules);
		}
		if (!Assignment.ELIGIBLE.equals(result) || evaluatedAt == null || changedAt == null
				|| !evaluatedAt.isAfter(changedAt)) {
			return OUTDATED;
		}
		return null;
	}
}
