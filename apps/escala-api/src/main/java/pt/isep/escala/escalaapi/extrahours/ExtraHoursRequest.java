package pt.isep.escala.escalaapi.extrahours;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;
import pt.isep.escala.escalaapi.piquete.ConfirmedShifts.HeldShift;

/**
 * Extra time a professional served outside their scheduled shift (SCRUM-84, ADR 0022): an extension of a shift, or an
 * off-hours call-out. IN_PROGRESS until the member adds the end, then WAITING for a supervisor, who approves it or
 * rejects it. The member can contest the first rejection once (CONTESTED); a second one is final (REJECTED_AGAIN).
 */
@Entity
@Table(name = "extra_hours_request")
class ExtraHoursRequest {

	enum Kind {
		EXTENSION,
		CALL_OUT
	}

	enum Status {
		IN_PROGRESS,
		WAITING,
		APPROVED,
		REJECTED,
		CONTESTED,
		REJECTED_AGAIN
	}

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID memberId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 9)
	private Kind kind;

	// The shift an extension follows, and its start; the extension starts when that shift ended
	@Column(name = "assignment_id")
	private UUID assignmentId;

	private Instant shiftStartsAt;

	@Column(nullable = false)
	private Instant startsAt;

	// Null while it is still going on
	private Instant endsAt;

	@Column(nullable = false, length = 500)
	private String reason;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 14)
	private Status status;

	@Column(nullable = false)
	private Instant createdAt;

	// When the supervisors were asked
	@Column(name = "submitted_at")
	private Instant submittedAt;

	// The first rejection, kept when the member contests it
	private UUID rejectedBy;

	private Instant rejectedAt;

	@Column(length = 500)
	private String rejectionReason;

	@Column(name = "contested_at")
	private Instant contestedAt;

	@Column(length = 500)
	private String contestComment;

	// The last word: an approval, or the second rejection with its reason
	private UUID decidedBy;

	private Instant decidedAt;

	@Column(length = 500)
	private String finalRejectionReason;

	@Version
	private long version;

	protected ExtraHoursRequest() {
	}

	private ExtraHoursRequest(UUID memberId, Kind kind, Instant startsAt, String reason, Instant createdAt) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.kind = kind;
		this.startsAt = startsAt;
		this.reason = reason;
		this.status = Status.IN_PROGRESS;
		this.createdAt = createdAt;
	}

	static ExtraHoursRequest callOut(UUID memberId, Instant startsAt, String reason, Instant createdAt) {
		return new ExtraHoursRequest(memberId, Kind.CALL_OUT, startsAt, reason, createdAt);
	}

	static ExtraHoursRequest extension(UUID memberId, HeldShift shift, String reason, Instant createdAt) {
		ExtraHoursRequest request = new ExtraHoursRequest(memberId, Kind.EXTENSION, shift.endsAt(), reason, createdAt);
		request.assignmentId = shift.assignmentId();
		request.shiftStartsAt = shift.startsAt();
		return request;
	}

	/** The extra time is over: the supervisors can decide it. */
	void end(Instant at, Instant now) {
		this.endsAt = at;
		this.status = Status.WAITING;
		this.submittedAt = now;
	}

	void approve(UUID supervisorId, Instant now) {
		this.status = Status.APPROVED;
		this.decidedBy = supervisorId;
		this.decidedAt = now;
	}

	/** The first rejection can be contested; the one after that is final. */
	void reject(UUID supervisorId, String why, Instant now) {
		if (status == Status.CONTESTED) {
			this.status = Status.REJECTED_AGAIN;
			this.decidedBy = supervisorId;
			this.decidedAt = now;
			this.finalRejectionReason = why;
		} else {
			this.status = Status.REJECTED;
			this.rejectedBy = supervisorId;
			this.rejectedAt = now;
			this.rejectionReason = why;
		}
	}

	void contest(String comment, Instant now) {
		this.status = Status.CONTESTED;
		this.contestedAt = now;
		this.contestComment = comment;
	}

	/** Waiting for a supervisor's decision, the first or the one after a contest. */
	boolean isWaiting() {
		return status == Status.WAITING || status == Status.CONTESTED;
	}

	boolean wasApprovedBy(UUID supervisorId) {
		return status == Status.APPROVED && supervisorId.equals(decidedBy);
	}

	/** Did this supervisor already reject it with this reason, the first time or the second? */
	boolean wasRejectedBy(UUID supervisorId, String why) {
		return supervisorId.equals(rejectedBy) && why.equals(rejectionReason)
				|| supervisorId.equals(decidedBy) && why.equals(finalRejectionReason);
	}

	/**
	 * Does it keep the member from registering this time ({@code to} null: still going on)? One in progress counts from
	 * its start onwards. One rejected only once does not count, so the member can register the time again.
	 */
	boolean blocks(Instant from, Instant to) {
		return status != Status.REJECTED && (to == null || startsAt.isBefore(to))
				&& (endsAt == null || endsAt.isAfter(from));
	}

	UUID getId() {
		return id;
	}

	UUID getMemberId() {
		return memberId;
	}

	Kind getKind() {
		return kind;
	}

	Instant getShiftStartsAt() {
		return shiftStartsAt;
	}

	Instant getStartsAt() {
		return startsAt;
	}

	Instant getEndsAt() {
		return endsAt;
	}

	String getReason() {
		return reason;
	}

	Status getStatus() {
		return status;
	}

	String getRejectionReason() {
		return rejectionReason;
	}

	String getContestComment() {
		return contestComment;
	}

	String getFinalRejectionReason() {
		return finalRejectionReason;
	}

	/** When a supervisor last decided; null when nobody has. */
	Instant getLastDecisionAt() {
		return decidedAt != null ? decidedAt : rejectedAt;
	}

	long getVersion() {
		return version;
	}
}
