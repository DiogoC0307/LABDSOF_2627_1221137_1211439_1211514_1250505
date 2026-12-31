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
 * A request to cover one slot whose member can't come (SCRUM-72; opened by SCRUM-71). OPEN until it is filled, a
 * publication puts a member on the slot (SCRUM-205) or its shift starts.
 * When the corps requires the supervisor's approval (SCRUM-74), a member's acceptance makes it AWAITING
 * until the supervisor fills it or sends it back to the other members asked (OPEN, UC05 3a). The supervisor is alerted at most once: when nobody is free and qualified, or when nobody accepts in
 * time. Alerted and still OPEN, a supervisor can assign a member directly (SCRUM-86), which fills it too.
 */
@Entity
@Table(name = "cover_request")
class CoverRequest {

	/** Why the slot opened: the member said they can't come, or did not answer in time (SCRUM-71 AC2). */
	enum Reason {
		CANNOT_COME,
		NO_ANSWER
	}

	enum Status {
		OPEN,
		AWAITING,
		FILLED,
		CLOSED
	}

	/** Why the supervisor was alerted (SCRUM-72 AC3 and AC4). */
	enum Escalation {
		NO_CANDIDATES,
		NO_ACCEPTANCE
	}

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID slotId;

	@Column(nullable = false)
	private UUID piqueteId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 11)
	private SlotRole role;

	@Column(nullable = false)
	private Instant startsAt;

	@Column(nullable = false)
	private Instant endsAt;

	private UUID vacatedMemberId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 11)
	private Reason reason;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 8)
	private Status status;

	// When the slot opened: the start of the time to cover (SCRUM-73 AC3)
	@Column(nullable = false)
	private Instant openedAt;

	@Enumerated(EnumType.STRING)
	@Column(length = 13)
	private Escalation escalation;

	private Instant escalatedAt;

	// Since when nobody is asked nor being checked, until the supervisor is alerted (SCRUM-86); null while someone is
	private Instant nobodyLeftSince;

	// Who accepted, and when (SCRUM-73): set with FILLED by CoverRequestRepository.fill, the first stored answer
	private UUID filledByMemberId;

	private Instant filledAt;

	// SCRUM-74: who accepted and waits for the supervisor, since when; who decided last, when, and why they rejected
	private UUID awaitingMemberId;

	private Instant awaitingSince;

	private UUID decidedBy;

	private Instant decidedAt;

	@Column(length = 500)
	private String rejectionReason;

	// A change made from an older copy fails, so it never undoes an acceptance (ADR 0021)
	@Version
	private long version;

	protected CoverRequest() {
	}

	@SuppressWarnings("java:S107") // The slot, its shift, who held it, why and when it opened
	CoverRequest(UUID id, UUID slotId, UUID piqueteId, SlotRole role, Instant startsAt, Instant endsAt,
			UUID vacatedMemberId, Reason reason, Instant openedAt) {
		this.id = id;
		this.slotId = slotId;
		this.piqueteId = piqueteId;
		this.role = role;
		this.startsAt = startsAt;
		this.endsAt = endsAt;
		this.vacatedMemberId = vacatedMemberId;
		this.reason = reason;
		this.status = Status.OPEN;
		this.openedAt = openedAt;
	}

	UUID getId() {
		return id;
	}

	UUID getSlotId() {
		return slotId;
	}

	UUID getPiqueteId() {
		return piqueteId;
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

	UUID getVacatedMemberId() {
		return vacatedMemberId;
	}

	Reason getReason() {
		return reason;
	}

	Status getStatus() {
		return status;
	}

	Instant getOpenedAt() {
		return openedAt;
	}

	Escalation getEscalation() {
		return escalation;
	}

	Instant getEscalatedAt() {
		return escalatedAt;
	}

	UUID getFilledByMemberId() {
		return filledByMemberId;
	}

	Instant getFilledAt() {
		return filledAt;
	}

	UUID getAwaitingMemberId() {
		return awaitingMemberId;
	}

	Instant getAwaitingSince() {
		return awaitingSince;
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

	boolean isAwaiting() {
		return status == Status.AWAITING;
	}

	/**
	 * The supervisor rejects the member's acceptance (SCRUM-74 AC4): the request is open again for the other members
	 * asked. False unless it was waiting for the supervisor.
	 */
	boolean rejected(UUID supervisorId, String reason, Instant at) {
		if (!isAwaiting()) {
			return false;
		}
		this.status = Status.OPEN;
		this.awaitingMemberId = null;
		this.awaitingSince = null;
		this.decidedBy = supervisorId;
		this.decidedAt = at;
		this.rejectionReason = reason;
		return true;
	}

	boolean isOpen() {
		return status == Status.OPEN;
	}

	Instant getNobodyLeftSince() {
		return nobodyLeftSince;
	}

	/** Nobody is left to ask, from the first time it is found; or someone is again. */
	void nobodyLeft(boolean nobody, Instant at) {
		if (!nobody) {
			this.nobodyLeftSince = null;
		} else if (nobodyLeftSince == null) {
			this.nobodyLeftSince = at;
		}
	}

	/** Alerts the supervisor once; false when the request is no longer open or was already escalated. */
	boolean escalate(Escalation why, Instant at) {
		if (!isOpen() || escalation != null) {
			return false;
		}
		this.escalation = why;
		this.escalatedAt = at;
		return true;
	}

	/** The request goes on for another slot of the shift, alike, as a publication filled this one (SCRUM-205). */
	void moveTo(UUID openSlotId) {
		this.slotId = openSlotId;
	}

	/**
	 * The request is over: the shift has started with nobody covering, or before the supervisor decided; or a publication
	 * put a member on the slot (SCRUM-205).
	 */
	void close() {
		this.status = Status.CLOSED;
		this.awaitingMemberId = null;
		this.awaitingSince = null;
	}
}
