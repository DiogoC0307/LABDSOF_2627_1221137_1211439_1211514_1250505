package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

/**
 * A member asks one colleague to swap two published shifts (SCRUM-68). PENDING until the colleague declines or accepts.
 * Accepting exchanges the two published holders (SCRUM-69). When the corps requires the supervisor's approval
 * (SCRUM-74), an accepted swap waits in AWAITING_APPROVAL until the supervisor applies it (ACCEPTED) or rejects it
 * (REJECTED, with a reason). It is also REJECTED, by nobody, when a published week changes one of its shifts before that
 * (SCRUM-206).
 */
@Entity
@Table(name = "swap_request")
class SwapRequest {

	enum Status {
		PENDING,
		DECLINED,
		ACCEPTED,
		AWAITING_APPROVAL,
		REJECTED
	}

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID requesterId;

	@Column(nullable = false)
	private UUID colleagueId;

	@Column(nullable = false)
	private UUID requesterAssignmentId;

	@Column(nullable = false)
	private UUID colleagueAssignmentId;

	@Column(nullable = false)
	private UUID requesterSlotId;

	@Column(nullable = false)
	private UUID colleagueSlotId;

	@Column(nullable = false)
	private UUID requesterPiqueteId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 11)
	private SlotRole requesterRole;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 11)
	private SlotRole colleagueRole;

	@Column(nullable = false)
	private Instant requesterStartsAt;

	@Column(nullable = false)
	private Instant requesterEndsAt;

	@Column(nullable = false)
	private Instant colleagueStartsAt;

	@Column(nullable = false)
	private Instant colleagueEndsAt;

	@Column(nullable = false, length = 8)
	private String week;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 17)
	private Status status;

	@Column(nullable = false)
	private Instant createdAt;

	private Instant declinedAt;

	private Instant acceptedAt;

	// SCRUM-74: when it started waiting for the supervisor, who decided and when, and why it was rejected
	private Instant approvalRequestedAt;

	private UUID decidedBy;

	private Instant decidedAt;

	@Column(length = 500)
	private String rejectionReason;

	// An approval and a rejection sent at once: only the first stored decision counts (RNF05)
	@Version
	private long version;

	protected SwapRequest() {
	}

	@SuppressWarnings("java:S107") // Both shifts, who holds each, and when the request was made
	SwapRequest(UUID id, Assignment requesterShift, Assignment colleagueShift, String week, Instant createdAt) {
		this.id = id;
		this.requesterId = requesterShift.getMemberId();
		this.colleagueId = colleagueShift.getMemberId();
		this.requesterAssignmentId = requesterShift.getId();
		this.colleagueAssignmentId = colleagueShift.getId();
		this.requesterSlotId = requesterShift.getSlotId();
		this.colleagueSlotId = colleagueShift.getSlotId();
		this.requesterPiqueteId = requesterShift.getPiqueteId();
		this.requesterRole = requesterShift.getRole();
		this.colleagueRole = colleagueShift.getRole();
		this.requesterStartsAt = requesterShift.getStartsAt();
		this.requesterEndsAt = requesterShift.getEndsAt();
		this.colleagueStartsAt = colleagueShift.getStartsAt();
		this.colleagueEndsAt = colleagueShift.getEndsAt();
		this.week = week;
		this.status = Status.PENDING;
		this.createdAt = createdAt;
	}

	UUID getId() {
		return id;
	}

	UUID getRequesterId() {
		return requesterId;
	}

	UUID getColleagueId() {
		return colleagueId;
	}

	UUID getRequesterAssignmentId() {
		return requesterAssignmentId;
	}

	UUID getColleagueAssignmentId() {
		return colleagueAssignmentId;
	}

	UUID getRequesterSlotId() {
		return requesterSlotId;
	}

	UUID getColleagueSlotId() {
		return colleagueSlotId;
	}

	UUID getRequesterPiqueteId() {
		return requesterPiqueteId;
	}

	SlotRole getRequesterRole() {
		return requesterRole;
	}

	SlotRole getColleagueRole() {
		return colleagueRole;
	}

	Instant getRequesterStartsAt() {
		return requesterStartsAt;
	}

	Instant getRequesterEndsAt() {
		return requesterEndsAt;
	}

	Instant getColleagueStartsAt() {
		return colleagueStartsAt;
	}

	Instant getColleagueEndsAt() {
		return colleagueEndsAt;
	}

	String getWeek() {
		return week;
	}

	Status getStatus() {
		return status;
	}

	Instant getCreatedAt() {
		return createdAt;
	}

	Instant getAcceptedAt() {
		return acceptedAt;
	}

	Instant getApprovalRequestedAt() {
		return approvalRequestedAt;
	}

	UUID getDecidedBy() {
		return decidedBy;
	}

	Instant getDecidedAt() {
		return decidedAt;
	}

	String getRejectionReason() {
		return rejectionReason;
	}

	boolean isPending() {
		return status == Status.PENDING;
	}

	boolean isAwaitingApproval() {
		return status == Status.AWAITING_APPROVAL;
	}

	/** The colleague accepted and the corps requires approval: nothing changes until the supervisor decides. */
	boolean awaitApproval(Instant at) {
		if (!isPending()) {
			return false;
		}
		this.status = Status.AWAITING_APPROVAL;
		this.approvalRequestedAt = at;
		if (acceptedAt == null) {
			this.acceptedAt = at;
		}
		return true;
	}

	/** The supervisor rejects it, with the reason both members will see. False unless it was waiting for them. */
	boolean reject(UUID supervisorId, String reason, Instant at) {
		if (!isAwaitingApproval()) {
			return false;
		}
		this.status = Status.REJECTED;
		this.rejectionReason = reason;
		this.decidedBy = supervisorId;
		this.decidedAt = at;
		return true;
	}

	/** One of its shifts changed while it waited, for the colleague or the supervisor: nobody decided it (SCRUM-206). */
	void end(String reason, Instant at) {
		this.status = Status.REJECTED;
		this.rejectionReason = reason;
		this.decidedAt = at;
	}

	/** Whether it ended because one of its shifts changed. A supervisor who rejects it is always recorded (SCRUM-206). */
	boolean isEndedByShiftChange() {
		return status == Status.REJECTED && decidedBy == null;
	}

	/** The supervisor approves it; {@link #accept} then records that the schedules changed. */
	void approvedBy(UUID supervisorId, Instant at) {
		this.decidedBy = supervisorId;
		this.decidedAt = at;
	}

	/** The colleague declines. False when the request is no longer pending. */
	boolean decline(Instant at) {
		if (!isPending()) {
			return false;
		}
		this.status = Status.DECLINED;
		this.declinedAt = at;
		return true;
	}

	/** The colleague has agreed. The schedules change only once a current eligible evaluation exists (SCRUM-79). */
	void markColleagueAccepted(Instant at) {
		if (acceptedAt == null) {
			this.acceptedAt = at;
		}
	}

	/**
	 * The schedules change: the colleague accepted, or the supervisor approved (SCRUM-74). False when the request is
	 * neither pending nor waiting for the supervisor. The colleague's acceptance time is kept.
	 */
	boolean accept(Instant at) {
		if (!isPending() && !isAwaitingApproval()) {
			return false;
		}
		this.status = Status.ACCEPTED;
		if (acceptedAt == null) {
			this.acceptedAt = at;
		}
		return true;
	}
}
