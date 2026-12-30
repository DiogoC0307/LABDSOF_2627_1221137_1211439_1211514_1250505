package pt.isep.escala.escalaapi.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * Members receive notifications about schedule publication and changes to their own shifts, and about cover requests
 * (SCRUM-72): the member asked to cover, and the supervisor.
 */
@Entity
@Table(name = "notification")
class Notification {

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID memberId;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 32)
	private NotificationType type;

	@Column(nullable = false, length = 8)
	private String week;

	private UUID piqueteId;

	private Instant startsAt;

	private Instant endsAt;

	private Instant previousStartsAt;

	private Instant previousEndsAt;

	private Integer shiftCount;

	// The cover request it is about, the slot's function and why nobody covers it (SCRUM-72)
	private UUID coverRequestId;

	@Column(length = 11)
	private String role;

	@Column(length = 13)
	private String reason;

	// The slot the member is asked to confirm (SCRUM-70)
	private UUID slotId;
	// The swap it is about, and the function of the other shift (SCRUM-68)
	private UUID swapRequestId;

	@Column(length = 11)
	private String counterpartRole;

	// The extra hours it is about (SCRUM-84)
	private UUID extraHoursId;

	// Why the supervisor rejected a swap or a cover (SCRUM-74 AC2), or extra hours (SCRUM-84), or assigned the member
	// directly (SCRUM-86), or that the rules refused a swap (SCRUM-219). Of a cover overload warning, a CoverOverload
	// as JSON (SCRUM-199)
	@Column(length = 500)
	private String note;

	@Column(nullable = false)
	private Instant createdAt;

	private Instant readAt;

	// When the member cleared it from their list; the row stays (SCRUM-228). Only the queries use it
	@Column(name = "cleared_at")
	private Instant clearedAt;

	protected Notification() {
	}

	@SuppressWarnings("java:S107")
	Notification(UUID memberId, NotificationType type, String week, UUID piqueteId, Instant startsAt, Instant endsAt,
			Instant previousStartsAt, Instant previousEndsAt, Integer shiftCount, Instant createdAt) {
		this.id = UUID.randomUUID();
		this.memberId = memberId;
		this.type = type;
		this.week = week;
		this.piqueteId = piqueteId;
		this.startsAt = startsAt;
		this.endsAt = endsAt;
		this.previousStartsAt = previousStartsAt;
		this.previousEndsAt = previousEndsAt;
		this.shiftCount = shiftCount;
		this.createdAt = createdAt;
	}

	/** About a cover request: which one, the slot's function, and why nobody covers it (null unless escalated). */
	Notification aboutCover(UUID coverRequestId, String role, String reason) {
		this.coverRequestId = coverRequestId;
		this.role = role;
		this.reason = reason;
		return this;
	}

	/** About a shift confirmation: the slot the member answers for. */
	Notification aboutSlot(UUID slotId) {
		this.slotId = slotId;
		return this;
	}

	UUID getSlotId() {
		return slotId;
	}

	/**
	 * About a swap (SCRUM-68). {@code role} is the function of the shift in startsAt (the member who asked).
	 * {@code counterpartRole} is the function of the shift in previousStartsAt (the colleague's).
	 */
	Notification aboutSwap(UUID swapRequestId, String role, String counterpartRole) {
		this.swapRequestId = swapRequestId;
		this.role = role;
		this.counterpartRole = counterpartRole;
		return this;
	}

	/** About extra hours (SCRUM-84); their time is in startsAt and endsAt. */
	Notification aboutExtraHours(UUID extraHoursId) {
		this.extraHoursId = extraHoursId;
		return this;
	}

	/** The supervisor's reason for a rejection (SCRUM-74, SCRUM-84). */
	Notification withNote(String text) {
		this.note = text;
		return this;
	}

	String getNote() {
		return note;
	}

	UUID getId() {
		return id;
	}

	UUID getMemberId() {
		return memberId;
	}

	NotificationType getType() {
		return type;
	}

	String getWeek() {
		return week;
	}

	UUID getPiqueteId() {
		return piqueteId;
	}

	Instant getStartsAt() {
		return startsAt;
	}

	Instant getEndsAt() {
		return endsAt;
	}

	Instant getPreviousStartsAt() {
		return previousStartsAt;
	}

	Instant getPreviousEndsAt() {
		return previousEndsAt;
	}

	Integer getShiftCount() {
		return shiftCount;
	}

	UUID getCoverRequestId() {
		return coverRequestId;
	}

	String getRole() {
		return role;
	}

	String getReason() {
		return reason;
	}

	UUID getSwapRequestId() {
		return swapRequestId;
	}

	UUID getExtraHoursId() {
		return extraHoursId;
	}

	String getCounterpartRole() {
		return counterpartRole;
	}

	Instant getCreatedAt() {
		return createdAt;
	}

	Instant getReadAt() {
		return readAt;
	}
}
