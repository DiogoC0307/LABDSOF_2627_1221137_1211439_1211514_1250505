package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * A member asks one colleague to swap two published shifts (SCRUM-68). PENDING until the colleague declines or accepts.
 * Accepting exchanges the two published holders (SCRUM-69).
 */
@Entity
@Table(name = "swap_request")
class SwapRequest {

	enum Status {
		PENDING,
		DECLINED,
		ACCEPTED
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
	@Column(nullable = false, length = 8)
	private Status status;

	@Column(nullable = false)
	private Instant createdAt;

	private Instant declinedAt;

	private Instant acceptedAt;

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

	boolean isPending() {
		return status == Status.PENDING;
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

	/** The colleague accepts and the schedules change. False when the request is no longer pending. */
	boolean accept(Instant at) {
		if (!isPending()) {
			return false;
		}
		this.status = Status.ACCEPTED;
		this.acceptedAt = at;
		return true;
	}
}
