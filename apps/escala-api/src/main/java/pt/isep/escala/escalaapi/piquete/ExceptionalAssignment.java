package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * The record of a member a supervisor assigned directly (SCRUM-86, ADR 0023, RF23). It holds while that member is on that
 * slot at those times, whichever assignment says so: a swap changes the member of the assignment, and publishing the week
 * again replaces it.
 */
@Entity
@Table(name = "exceptional_assignment")
class ExceptionalAssignment {

	private static final String WEEKLY_HOURS = "RN12";

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID coverRequestId;

	@Column(nullable = false)
	private UUID piqueteId;

	@Column(nullable = false)
	private UUID slotId;

	@Column(nullable = false)
	private UUID memberId;

	@Column(nullable = false)
	private Instant startsAt;

	@Column(nullable = false)
	private Instant endsAt;

	@Column(nullable = false, length = 255)
	private String overriddenRules;

	@Column(nullable = false, length = 500)
	private String reason;

	@Column(nullable = false)
	private UUID assignedBy;

	@Column(nullable = false)
	private Instant assignedAt;

	@Column(nullable = false, length = 64)
	private String engineVersion;

	protected ExceptionalAssignment() {
	}

	ExceptionalAssignment(CoverRequest request, DirectCheck check, String reason, UUID assignedBy, Instant assignedAt) {
		this.id = UUID.randomUUID();
		this.coverRequestId = request.getId();
		this.piqueteId = request.getPiqueteId();
		this.slotId = request.getSlotId();
		this.memberId = check.getMemberId();
		this.startsAt = request.getStartsAt();
		this.endsAt = request.getEndsAt();
		this.overriddenRules = String.join(",", check.getViolatedRules());
		this.reason = reason;
		this.assignedBy = assignedBy;
		this.assignedAt = assignedAt;
		this.engineVersion = check.getEngineVersion();
	}

	UUID getPiqueteId() {
		return piqueteId;
	}

	String getReason() {
		return reason;
	}

	Instant getAssignedAt() {
		return assignedAt;
	}

	/** Whether this supervisor made it for this member: the same request sent twice. */
	boolean isBy(UUID supervisorId, UUID assignedMemberId) {
		return assignedBy.equals(supervisorId) && memberId.equals(assignedMemberId);
	}

	boolean holdsFor(UUID slot, UUID member, Instant start, Instant end) {
		return slotId.equals(slot) && memberId.equals(member) && startsAt.equals(start) && endsAt.equals(end);
	}

	/**
	 * Whether it lets the member have this shift although they fail this rule: RN12 on every shift of theirs in a week of
	 * this one, as it counts the whole week; any other only on this shift.
	 */
	boolean covers(String rule, Assignment shift) {
		if (!List.of(overriddenRules.split(",")).contains(rule)) {
			return false;
		}
		return WEEKLY_HOURS.equals(rule)
				? memberId.equals(shift.getMemberId()) && sharesAWeekWith(shift)
				: holdsFor(shift.getSlotId(), shift.getMemberId(), shift.getStartsAt(), shift.getEndsAt());
	}

	private boolean sharesAWeekWith(Assignment shift) {
		return !monday(startsAt).isAfter(monday(shift.getEndsAt().minusNanos(1)))
				&& !monday(shift.getStartsAt()).isAfter(monday(endsAt.minusNanos(1)));
	}

	private static LocalDate monday(Instant instant) {
		return IsoWeek.of(LocalDate.ofInstant(instant, PiqueteService.LISBON)).monday();
	}
}
