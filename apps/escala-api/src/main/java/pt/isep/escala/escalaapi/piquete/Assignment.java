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
 * A member is assigned to a slot in a shift: by a published week (publicationId), or by accepting a cover request
 * or being assigned to it directly (coverRequestId, SCRUM-73, SCRUM-86), never both
 */
@Entity
@Table(name = "assignment")
class Assignment {

	enum Status {
		PROPOSED,
		CONFIRMED,
		CANCELLED
	}

	/**
	 * Assignments a published week has just confirmed, in its transaction: their members are no longer asked to cover
	 * another slot at the same time (SCRUM-73, ADR 0021)
	 */
	record Confirmed(List<Assignment> assignments) {
	}

	/**
	 * Assignments a published week has just cancelled, in its transaction, because it changed or deleted their shifts: a
	 * swap still waiting on one of them can no longer happen (SCRUM-206)
	 */
	record Cancelled(List<Assignment> assignments) {
	}

	enum EvaluationState {
		PENDING,
		EVALUATED,
		FAILED // In case the worker cannot evaluate after a timeout, or the answer is invalid
	}

	static final String ELIGIBLE = "ELIGIBLE";
	static final String INELIGIBLE = "INELIGIBLE";

	@Id
	private UUID id;

	private UUID publicationId;

	private UUID coverRequestId;

	@Column(nullable = false)
	private UUID piqueteId;

	@Column(nullable = false)
	private UUID slotId;

	@Column(nullable = false)
	private UUID memberId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 11)
	private SlotRole role;

	@Column(nullable = false)
	private Instant startsAt;

	@Column(nullable = false)
	private Instant endsAt;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 9)
	private Status status;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 9)
	private EvaluationState evaluationState;

	@Column(length = 10)
	private String result;

	@Column(length = 255)
	private String violatedRules; // Codes of the violated rules

	@Column(length = 255)
	private String overridableRules; // Those of them a recorded override may cover (SCRUM-86)

	@Column(length = 64)
	private String engineVersion;

	private UUID evaluationEventId;

	@Column(nullable = false)
	private Instant proposedAt;

	/** When the slot or the member on it last changed. An evaluation older than this is outdated (SCRUM-79). */
	@Column(nullable = false)
	private Instant changedAt;

	// When the answer (or the failure) came back
	@Column
	private Instant evaluatedAt;

	// When the week was published with this assignment
	@Column
	private Instant confirmedAt;

	protected Assignment() {
	}

	@SuppressWarnings("java:S107")
	Assignment(UUID id, UUID publicationId, UUID piqueteId, UUID slotId, UUID memberId, SlotRole role,
			Instant startsAt, Instant endsAt, Instant proposedAt) {
		this.id = id;
		this.publicationId = publicationId;
		this.piqueteId = piqueteId;
		this.slotId = slotId;
		this.memberId = memberId;
		this.role = role;
		this.startsAt = startsAt;
		this.endsAt = endsAt;
		this.status = Status.PROPOSED;
		this.evaluationState = EvaluationState.PENDING;
		this.proposedAt = proposedAt;
		this.changedAt = proposedAt;
	}

	/**
	 * The member who accepted a cover request holds its slot at once (SCRUM-73, ADR 0021): CONFIRMED, with the check
	 * that asked them as its evaluation.
	 */
	static Assignment ofCover(CoverRequest request, CoverOffer offer, Instant at) {
		return filling(request, offer.getMemberId(), List.of(), offer.getEngineVersion(), offer.getEvaluatedAt(), at);
	}

	/**
	 * The member a supervisor assigned directly holds the slot at once (SCRUM-86, ADR 0023), with the check they were
	 * assigned with. Its violated rules, if any, are those the supervisor overrode.
	 */
	static Assignment direct(CoverRequest request, DirectCheck check, Instant at) {
		return filling(request, check.getMemberId(), check.getViolatedRules(), check.getEngineVersion(),
				check.getEvaluatedAt(), at);
	}

	private static Assignment filling(CoverRequest request, UUID memberId, List<String> violated, String engine,
			Instant evaluatedAt, Instant at) {
		Assignment assignment = new Assignment(UUID.randomUUID(), null, request.getPiqueteId(), request.getSlotId(),
				memberId, request.getRole(), request.getStartsAt(), request.getEndsAt(), at);
		assignment.coverRequestId = request.getId();
		assignment.evaluationState = EvaluationState.EVALUATED;
		assignment.result = violated.isEmpty() ? ELIGIBLE : INELIGIBLE;
		assignment.violatedRules = String.join(",", violated);
		assignment.engineVersion = engine;
		assignment.evaluatedAt = evaluatedAt;
		assignment.confirm(at);
		return assignment;
	}

	UUID getId() {
		return id;
	}

	UUID getCoverRequestId() {
		return coverRequestId;
	}

	UUID getPublicationId() {
		return publicationId;
	}

	UUID getPiqueteId() {
		return piqueteId;
	}

	UUID getSlotId() {
		return slotId;
	}

	UUID getMemberId() {
		return memberId;
	}

	SlotRole getRole() {
		return role;
	}

	Instant getStartsAt() {
		return startsAt;
	}

	Instant getEndsAt() {
		return endsAt;
	}

	Status getStatus() {
		return status;
	}

	EvaluationState getEvaluationState() {
		return evaluationState;
	}

	String getResult() {
		return result;
	}

	String getEngineVersion() {
		return engineVersion;
	}

	UUID getEvaluationEventId() {
		return evaluationEventId;
	}

	Instant getProposedAt() {
		return proposedAt;
	}

	Instant getEvaluatedAt() {
		return evaluatedAt;
	}

	Instant getChangedAt() {
		return changedAt;
	}

	List<String> getViolatedRules() {
		return codes(violatedRules);
	}

	static List<String> codes(String rules) {
		return rules == null || rules.isBlank() ? List.of() : Arrays.asList(rules.split(","));
	}

	/** Refused only by rules a supervisor may override (SCRUM-86); whether one did is in the records of it. */
	boolean canBeOverridden() {
		List<String> violated = getViolatedRules();
		return evaluationState == EvaluationState.EVALUATED && !violated.isEmpty()
				&& codes(overridableRules).containsAll(violated);
	}

	/** Which of the rules just answered as violated can be overridden. */
	void overridable(List<String> rules) {
		this.overridableRules = String.join(",", rules);
	}

	boolean isPending() {
		return evaluationState == EvaluationState.PENDING;
	}

	// Evaluation is refused if it failed or was evaluated as ineligible
	boolean isRefused() {
		return evaluationState == EvaluationState.FAILED || INELIGIBLE.equals(result);
	}

	/**
	 * The worker's answer. An answer that is not newer than the one already stored is ignored (outdated, SCRUM-79):
	 * the slot is not changed.
	 */
	boolean evaluated(String answer, List<String> violated, String engine, Instant at, UUID eventId) {
		if (at == null || !(ELIGIBLE.equals(answer) || INELIGIBLE.equals(answer))) {
			return false;
		}
		if (evaluatedAt != null && !at.isAfter(evaluatedAt)) {
			return false;
		}
		this.evaluationState = EvaluationState.EVALUATED;
		this.result = answer;
		this.violatedRules = violated == null ? "" : String.join(",", violated);
		this.engineVersion = engine;
		this.evaluatedAt = at;
		this.evaluationEventId = eventId;
		return true;
	}

	boolean failed(Instant at) {
		if (at == null || (evaluatedAt != null && !at.isAfter(evaluatedAt))) {
			return false;
		}
		this.evaluationState = EvaluationState.FAILED;
		this.evaluatedAt = at;
		return true;
	}

	/** The holder or the shift changed, so an evaluation from before this moment is no longer valid. */
	void noteChange(Instant at) {
		if (at != null && (changedAt == null || at.isAfter(changedAt))) {
			this.changedAt = at;
		}
	}

	void confirm(Instant at) {
		this.status = Status.CONFIRMED;
		this.confirmedAt = at;
	}

	void cancel() {
		this.status = Status.CANCELLED;
	}

	/** The published shift changes hands (SCRUM-69). */
	void giveTo(UUID memberId) {
		this.memberId = memberId;
	}
}
