package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * One member checked to be assigned directly to a slot nobody covered (SCRUM-86, ADR 0023). Its id is the assignmentId of
 * AvaliacaoPedida (purpose CANDIDATE), made from the facts sent: once they change, it is no longer the member's check.
 */
@Entity
@Table(name = "direct_check")
class DirectCheck {

	/** What the supervisor may do with the member. */
	enum Result {
		PENDING,
		ELIGIBLE,
		/** The only rules broken can be overridden, with a confirmation. */
		OVERRIDABLE,
		INELIGIBLE,
		NOT_CHECKED
	}

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID coverRequestId;

	@Column(nullable = false)
	private UUID memberId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 9)
	private Assignment.EvaluationState evaluationState;

	@Column(length = 10)
	private String result;

	@Column(length = 255)
	private String violatedRules;

	@Column(length = 255)
	private String overridableRules;

	@Column(length = 64)
	private String engineVersion;

	@Column(nullable = false)
	private Instant createdAt;

	private Instant evaluatedAt;

	protected DirectCheck() {
	}

	DirectCheck(UUID id, UUID coverRequestId, UUID memberId, Instant createdAt) {
		this.id = id;
		this.coverRequestId = coverRequestId;
		this.memberId = memberId;
		this.evaluationState = Assignment.EvaluationState.PENDING;
		this.createdAt = createdAt;
	}

	UUID getId() {
		return id;
	}

	UUID getMemberId() {
		return memberId;
	}

	String getEngineVersion() {
		return engineVersion;
	}

	Instant getEvaluatedAt() {
		return evaluatedAt;
	}

	List<String> getViolatedRules() {
		return Assignment.codes(violatedRules);
	}

	Result getResult() {
		return switch (evaluationState) {
			case PENDING -> Result.PENDING;
			case FAILED -> Result.NOT_CHECKED;
			case EVALUATED -> {
				if (Assignment.ELIGIBLE.equals(result)) {
					yield Result.ELIGIBLE;
				}
				List<String> violated = getViolatedRules();
				yield !violated.isEmpty() && Assignment.codes(overridableRules).containsAll(violated) ? Result.OVERRIDABLE
						: Result.INELIGIBLE;
			}
		};
	}

	boolean evaluated(String answer, List<String> violated, List<String> overridable, String engine, Instant at) {
		if (evaluationState != Assignment.EvaluationState.PENDING
				|| !(Assignment.ELIGIBLE.equals(answer) || Assignment.INELIGIBLE.equals(answer))) {
			return false;
		}
		this.evaluationState = Assignment.EvaluationState.EVALUATED;
		this.result = answer;
		this.violatedRules = String.join(",", violated);
		this.overridableRules = String.join(",", overridable);
		this.engineVersion = engine;
		this.evaluatedAt = at;
		return true;
	}

	boolean failed(Instant at) {
		if (evaluationState != Assignment.EvaluationState.PENDING) {
			return false;
		}
		this.evaluationState = Assignment.EvaluationState.FAILED;
		this.evaluatedAt = at;
		return true;
	}

	/** Back to pending, for a check the worker could not make. */
	void askedAgain() {
		this.evaluationState = Assignment.EvaluationState.PENDING;
	}
}
