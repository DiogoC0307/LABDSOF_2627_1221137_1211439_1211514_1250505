package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import pt.isep.escala.escalaapi.member.LicenceClass;

@Entity
@Table(name = "slot")
class Slot {

	@Id
	private UUID id;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false)
	private SlotRole role;

	@Column(nullable = false)
	private boolean requiresTas;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false)
	private SlotStatus status;

	@Column(nullable = false, unique = true)
	private UUID assignmentId;

	@Column(nullable = false)
	private Instant shiftStartsAt;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false)
	private PresenceStatus presenceStatus = PresenceStatus.UNCONFIRMED;

	@Column
	private Instant confirmationPromptSentAt;

	@ManyToOne(optional = false)
	@JoinColumn(name = "piquete_id")
	private Piquete piquete;

	protected Slot() {
	}

	Slot(UUID id, SlotRole role, SlotStatus status, UUID assignmentId) {
		this(id, role, status, assignmentId, Instant.now());
	}

	Slot(UUID id, SlotRole role, SlotStatus status, UUID assignmentId, Instant shiftStartsAt) {
		this(id, new SlotGroup(role, false), status, assignmentId, shiftStartsAt);
	}

	Slot(UUID id, SlotGroup group, SlotStatus status, UUID assignmentId, Instant shiftStartsAt) {
		this.id = id;
		this.role = group.role();
		this.requiresTas = group.requiresTas();
		this.status = status;
		this.assignmentId = assignmentId;
		this.shiftStartsAt = shiftStartsAt;
		this.presenceStatus = PresenceStatus.UNCONFIRMED;
	}

	UUID getId() {
		return id;
	}

	SlotRole getRole() {
		return role;
	}

	boolean requiresTas() {
		return requiresTas;
	}

	SlotGroup group() {
		return new SlotGroup(role, requiresTas);
	}

	/** The licence class its member needs: the shift's, on a Driver slot (RN03, SCRUM-161); null otherwise. */
	LicenceClass requiredLicenceClass() {
		return role == SlotRole.DRIVER && piquete != null ? piquete.getDriverLicenceClass() : null;
	}

	/** What the worker asks of the slot's member: a TAS (RN02) and a licence class (RN03), each when required. */
	SlotRequirements requirements() {
		return new SlotRequirements(group().requiredCertification(), requiredLicenceClass());
	}

	SlotStatus getStatus() {
		return status;
	}

	UUID getAssignmentId() {
		return assignmentId;
	}

	Instant getShiftStartsAt() {
		return shiftStartsAt;
	}

	void setShiftStartsAt(Instant shiftStartsAt) {
		this.shiftStartsAt = shiftStartsAt;
	}

	PresenceStatus getPresenceStatus() {
		return presenceStatus;
	}

	Instant getConfirmationPromptSentAt() {
		return confirmationPromptSentAt;
	}

	boolean shouldPromptConfirmation(Instant now, long advanceHours) {
		if (confirmationPromptSentAt != null || presenceStatus != PresenceStatus.UNCONFIRMED) {
			return false;
		}
		Instant triggerAt = shiftStartsAt.minusSeconds(advanceHours * 3600L);
		return !now.isBefore(triggerAt) && now.isBefore(shiftStartsAt);
	}

	void markConfirmationPromptSent(Instant sentAt) {
		this.confirmationPromptSentAt = sentAt;
	}

	/** "Confirm your shift tomorrow at 20:00: ..."; "today" when the question is sent on the shift's own day (SCRUM-70). */
	String confirmationPromptText(Instant now, ZoneId zoneId) {
		var start = shiftStartsAt.atZone(zoneId);
		long days = ChronoUnit.DAYS.between(now.atZone(zoneId).toLocalDate(), start.toLocalDate());
		String when = switch ((int) days) {
			case 0 -> "today";
			case 1 -> "tomorrow";
			default -> "on " + start.toLocalDate();
		};
		return "Confirm your shift %s at %02d:%02d: I'm coming / I can't come"
				.formatted(when, start.getHour(), start.getMinute());
	}

	/**
	 * Nobody answered the question by the deadline (SCRUM-71 AC2): a held slot that was asked in time, still
	 * unanswered, with the shift not yet started. A question sent after the deadline gave the member no time to answer.
	 */
	boolean answerDeadlinePassed(Instant now, long deadlineHours) {
		if (status != SlotStatus.FILLED || presenceStatus != PresenceStatus.UNCONFIRMED || confirmationPromptSentAt == null) {
			return false;
		}
		Instant deadline = shiftStartsAt.minusSeconds(deadlineHours * 3600L);
		return !now.isBefore(deadline) && now.isBefore(shiftStartsAt) && !confirmationPromptSentAt.isAfter(deadline);
	}

	/** Opens the slot because the member did not answer (SCRUM-71 AC2). */
	void markNoAnswer() {
		this.presenceStatus = PresenceStatus.NO_ANSWER;
		this.status = SlotStatus.OPEN;
	}

	/** Records member presence; returns true if the slot was freed because the member cannot come (AC3 / SCRUM-71). */
	boolean recordPresence(PresenceRequest.PresenceDecision decision) {
		if (decision == PresenceRequest.PresenceDecision.COMING) {
			this.presenceStatus = PresenceStatus.COMING;
			return false;
		}
		this.presenceStatus = PresenceStatus.CANNOT_COME;
		this.status = SlotStatus.OPEN;
		return true;
	}

	/** Someone has been proposed for the slot or holds it: a change to the shift's crew keeps it. */
	boolean isTaken() {
		return status == SlotStatus.PROPOSED || status == SlotStatus.FILLED;
	}

	/** An ELIGIBLE evaluation applies to a slot waiting for it, or to one whose evaluation failed and was replayed. */
	boolean markEligible() {
		if (status != SlotStatus.PENDING && status != SlotStatus.EVALUATION_FAILED) {
			return false;
		}
		this.status = SlotStatus.ELIGIBLE;
		return true;
	}

	/** A failed evaluation never applies a change (RF24): it only marks a slot that is still waiting for one. */
	boolean markEvaluationFailed() {
		if (status != SlotStatus.PENDING) {
			return false;
		}
		this.status = SlotStatus.EVALUATION_FAILED;
		return true;
	}

	/**
	 * A member accepted to cover the slot (SCRUM-73): it is held again, and the new holder has not yet said whether
	 * they come.
	 */
	void covered() {
		this.status = SlotStatus.FILLED;
		setConfirmation(Confirmation.NOT_ASKED);
	}

	/**
	 * What the member on a slot answered, and when they were asked. It belongs to them: whoever takes the slot after
	 * them is asked (SCRUM-222).
	 */
	record Confirmation(PresenceStatus answer, Instant askedAt) {

		static final Confirmation NOT_ASKED = new Confirmation(PresenceStatus.UNCONFIRMED, null);
	}

	Confirmation getConfirmation() {
		return new Confirmation(presenceStatus, confirmationPromptSentAt);
	}

	void setConfirmation(Confirmation confirmation) {
		this.presenceStatus = confirmation.answer();
		this.confirmationPromptSentAt = confirmation.askedAt();
	}

	// Returns the state of a published slot in a shift: FILLED when a member holds it, OPEN otherwise.
	void published(boolean held) {
		this.status = held ? SlotStatus.FILLED : SlotStatus.OPEN;
	}

	Piquete getPiquete() {
		return piquete;
	}

	void setPiquete(Piquete piquete) {
		this.piquete = piquete;
	}
}