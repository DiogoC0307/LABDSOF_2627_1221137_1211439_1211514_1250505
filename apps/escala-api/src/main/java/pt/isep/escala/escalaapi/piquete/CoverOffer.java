package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * One member checked for a cover request (SCRUM-72). Its id is the assignmentId of AvaliacaoPedida (purpose COVER).
 * The member is asked (OFFERED) only when the eligibility rules accept them (ADR 0007); a refusal, or a check that could
 * not be made, leaves them NOT_OFFERED. The member who takes the slot is ACCEPTED (SCRUM-73). An offer whose member
 * became unavailable or took another shift at the same time is withdrawn: NOT_OFFERED with the reason (ADR 0021). One
 * whose member's other shifts changed near this one is replaced by another, checked with those they have now (SCRUM-204).
 */
@Entity
@Table(name = "cover_offer")
class CoverOffer {

	enum Status {
		CHECKING,
		OFFERED,
		NOT_OFFERED,
		ACCEPTED
	}

	/** Why an offer stopped being valid after the member was asked (ADR 0021). */
	enum Withdrawal {
		UNAVAILABLE,
		ON_DUTY,
		/** The supervisor rejected the member's acceptance (SCRUM-74 AC4). */
		REJECTED
	}

	enum EvaluationState {
		PENDING,
		EVALUATED,
		FAILED
	}

	static final String ELIGIBLE = "ELIGIBLE";
	static final String INELIGIBLE = "INELIGIBLE";

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID coverRequestId;

	@Column(nullable = false)
	private UUID memberId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 11)
	private Status status;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 9)
	private EvaluationState evaluationState;

	@Column(length = 10)
	private String result;

	@Column(length = 255)
	private String violatedRules;

	@Column(length = 64)
	private String engineVersion;

	@Column(nullable = false)
	private Instant createdAt;

	private Instant evaluatedAt;

	private Instant offeredAt;

	@Enumerated(EnumType.STRING)
	@Column(length = 11)
	private Withdrawal withdrawnReason;

	private Instant withdrawnAt;

	private Instant acceptedAt;

	protected CoverOffer() {
	}

	CoverOffer(UUID id, UUID coverRequestId, UUID memberId, Instant createdAt) {
		this.id = id;
		this.coverRequestId = coverRequestId;
		this.memberId = memberId;
		this.status = Status.CHECKING;
		this.evaluationState = EvaluationState.PENDING;
		this.createdAt = createdAt;
	}

	/**
	 * The id of the check of this member with these other shifts, made from them (as for a swap, SCRUM-187): an offer with
	 * another id was checked with other shifts, and the answer to a check from before finds no offer.
	 */
	static UUID checkId(UUID coverRequestId, UUID memberId, List<ConfirmedShift> otherShifts) {
		String shifts = otherShifts.stream()
				.map(other -> other.startsAt() + "/" + other.endsAt() + "/" + other.period())
				.sorted()
				.collect(Collectors.joining(","));
		return UUID.nameUUIDFromBytes((coverRequestId + " " + memberId + " " + shifts).getBytes(StandardCharsets.UTF_8));
	}

	/**
	 * This offer, to be checked again with the member's shifts of now (SCRUM-204). An acceptance waiting for the supervisor
	 * still waits.
	 *
	 * @param stillAsked whether the member keeps having been asked, so that they are not told of this cover twice
	 */
	CoverOffer checkedAgain(UUID newId, boolean stillAsked, Instant at) {
		CoverOffer again = new CoverOffer(newId, coverRequestId, memberId, at);
		again.offeredAt = stillAsked || isAccepted() ? offeredAt : null;
		if (isAccepted()) {
			again.accept(acceptedAt);
		}
		return again;
	}

	UUID getId() {
		return id;
	}

	UUID getCoverRequestId() {
		return coverRequestId;
	}

	UUID getMemberId() {
		return memberId;
	}

	Status getStatus() {
		return status;
	}

	// When the answer (or the failure) came back
	Instant getEvaluatedAt() {
		return evaluatedAt;
	}

	// When the member was asked: the start of their time to answer (SCRUM-73)
	Instant getOfferedAt() {
		return offeredAt;
	}

	String getEngineVersion() {
		return engineVersion;
	}

	String getResult() {
		return result;
	}

	EvaluationState getEvaluationState() {
		return evaluationState;
	}

	List<String> getViolatedRules() {
		return violatedRules == null || violatedRules.isBlank()
				? List.of()
				: java.util.Arrays.asList(violatedRules.split(","));
	}

	Withdrawal getWithdrawnReason() {
		return withdrawnReason;
	}

	Instant getWithdrawnAt() {
		return withdrawnAt;
	}

	Instant getAcceptedAt() {
		return acceptedAt;
	}

	boolean isChecking() {
		return status == Status.CHECKING;
	}

	/** Why the check does not let the member have the slot, in the words to show; null when the rules accept them. */
	String refusal() {
		if (evaluationState == EvaluationState.PENDING) {
			return AssignmentBlock.CHECK_PENDING;
		}
		return evaluationState == EvaluationState.FAILED || INELIGIBLE.equals(result)
				? RuleReasons.text(getViolatedRules())
				: null;
	}

	/** The same reason as {@link #refusal()}, as a code. */
	RefusalDetail refusalDetail() {
		return evaluationState == EvaluationState.PENDING ? RefusalDetail.CHECK_PENDING
				: RefusalDetail.rules(getViolatedRules());
	}

	/**
	 * The worker's answer. The member is asked only when the rules accept them and the request is still open; false
	 * when the offer was already answered or the answer is not one. An acceptance waiting for the supervisor still waits:
	 * the approval reads the answer (SCRUM-204).
	 */
	boolean evaluated(String answer, String violated, String engine, Instant at, boolean requestOpen) {
		if (evaluationState != EvaluationState.PENDING || !(ELIGIBLE.equals(answer) || INELIGIBLE.equals(answer))) {
			return false;
		}
		this.evaluationState = EvaluationState.EVALUATED;
		this.result = answer;
		this.violatedRules = violated;
		this.engineVersion = engine;
		this.evaluatedAt = at;
		if (isAccepted()) {
			return true;
		}
		if (ELIGIBLE.equals(answer) && requestOpen && withdrawnReason == null) {
			this.status = Status.OFFERED;
			this.offeredAt = offeredAt == null ? at : offeredAt;
		} else {
			this.status = Status.NOT_OFFERED;
		}
		return true;
	}

	/** The check could not be made (RF24): the member is not asked. */
	boolean failed(Instant at) {
		if (evaluationState != EvaluationState.PENDING) {
			return false;
		}
		this.evaluationState = EvaluationState.FAILED;
		this.evaluatedAt = at;
		if (!isAccepted()) {
			this.status = Status.NOT_OFFERED;
		}
		return true;
	}

	boolean isOffered() {
		return status == Status.OFFERED;
	}

	boolean isAccepted() {
		return status == Status.ACCEPTED;
	}

	/** Whether the member hears that a publication filled the slot (SCRUM-205): was asked, and not refused by the supervisor. */
	boolean isToldWhenClosed() {
		return offeredAt != null && withdrawnReason != Withdrawal.REJECTED;
	}

	/**
	 * The member's facts changed after they were checked (ADR 0021): the answer the check gave no longer holds, so the
	 * member is not asked, or no longer. False when the offer was not waiting nor asked (refused, or already accepted).
	 */
	boolean withdraw(Withdrawal why, Instant at) {
		if (status != Status.CHECKING && status != Status.OFFERED) {
			return false;
		}
		this.status = Status.NOT_OFFERED;
		this.withdrawnReason = why;
		this.withdrawnAt = at;
		return true;
	}

	/** The supervisor rejected this member's acceptance (SCRUM-74 AC4): the member is no longer asked. */
	boolean rejected(Instant at) {
		if (status != Status.ACCEPTED) {
			return false;
		}
		this.status = Status.NOT_OFFERED;
		this.withdrawnReason = Withdrawal.REJECTED;
		this.withdrawnAt = at;
		return true;
	}

	/** The member took the slot (SCRUM-73), once their request was filled for them. */
	void accept(Instant at) {
		this.status = Status.ACCEPTED;
		this.acceptedAt = at;
	}
}
