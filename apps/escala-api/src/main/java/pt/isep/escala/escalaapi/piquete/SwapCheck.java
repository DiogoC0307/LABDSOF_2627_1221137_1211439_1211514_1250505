package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * One member checked for the shift they would take in a swap (SCRUM-79). Its id is the assignmentId of AvaliacaoPedida
 * (purpose SWAP). Nothing is applied until both sides of the swap are ELIGIBLE.
 */
@Entity
@Table(name = "swap_check")
class SwapCheck {

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID swapRequestId;

	@Column(nullable = false)
	private UUID memberId;

	@Column(nullable = false)
	private UUID slotId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 9)
	private Assignment.EvaluationState evaluationState;

	@Column(length = 10)
	private String result;

	@Column(length = 255)
	private String violatedRules;

	@Column(length = 64)
	private String engineVersion;

	private Instant evaluatedAt;

	private UUID evaluationEventId;

	protected SwapCheck() {
	}

	SwapCheck(UUID id, UUID swapRequestId, UUID memberId, UUID slotId) {
		this.id = id;
		this.swapRequestId = swapRequestId;
		this.memberId = memberId;
		this.slotId = slotId;
		this.evaluationState = Assignment.EvaluationState.PENDING;
	}

	UUID getId() {
		return id;
	}

	Assignment.EvaluationState getEvaluationState() {
		return evaluationState;
	}

	String getResult() {
		return result;
	}

	String getEngineVersion() {
		return engineVersion;
	}

	Instant getEvaluatedAt() {
		return evaluatedAt;
	}

	UUID getSwapRequestId() {
		return swapRequestId;
	}

	UUID getMemberId() {
		return memberId;
	}

	boolean isPending() {
		return evaluationState == Assignment.EvaluationState.PENDING;
	}

	/** The rules refuse this member. A check that failed says nothing about them (SCRUM-187). */
	boolean isRefused() {
		return evaluationState == Assignment.EvaluationState.EVALUATED && Assignment.INELIGIBLE.equals(result);
	}

	/** The worker could not evaluate it, after all its retries. */
	boolean isFailed() {
		return evaluationState == Assignment.EvaluationState.FAILED;
	}

	boolean isFreshEligible(Instant changedAt) {
		return AssignmentBlock.refusal(evaluationState, result, evaluatedAt, changedAt, rules()) == null;
	}

	List<String> rules() {
		return violatedRules == null || violatedRules.isBlank() ? List.of() : Arrays.asList(violatedRules.split(","));
	}

	String refusal() {
		return AssignmentBlock.refusal(evaluationState, result, evaluatedAt, evaluatedAt == null ? null : evaluatedAt.minusSeconds(1),
				rules());
	}

	/** An answer that is not newer than the stored one is ignored. */
	boolean evaluated(String answer, List<String> violated, String engine, Instant at, UUID eventId) {
		if (at == null || !(Assignment.ELIGIBLE.equals(answer) || Assignment.INELIGIBLE.equals(answer))) {
			return false;
		}
		if (evaluatedAt != null && !at.isAfter(evaluatedAt)) {
			return false;
		}
		this.evaluationState = Assignment.EvaluationState.EVALUATED;
		this.result = answer;
		this.violatedRules = violated == null ? "" : String.join(",", violated);
		this.engineVersion = engine;
		this.evaluatedAt = at;
		this.evaluationEventId = eventId;
		return true;
	}

	/** Back to pending, for a check that failed. The time it failed stays, so an answer from before it is ignored. */
	void askedAgain() {
		this.evaluationState = Assignment.EvaluationState.PENDING;
	}

	boolean failed(Instant at) {
		if (at == null || (evaluatedAt != null && !at.isAfter(evaluatedAt))) {
			return false;
		}
		this.evaluationState = Assignment.EvaluationState.FAILED;
		this.evaluatedAt = at;
		return true;
	}
}
