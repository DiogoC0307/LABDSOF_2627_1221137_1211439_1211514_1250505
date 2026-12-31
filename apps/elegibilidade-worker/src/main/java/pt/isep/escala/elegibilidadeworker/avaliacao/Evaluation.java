package pt.isep.escala.elegibilidadeworker.avaliacao;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "evaluation")
class Evaluation {

	// The walking skeleton's engine, which answered ELIGIBLE to everything; kept for the evaluations it made.
	static final String ENGINE_SEMPRE_ELEGIVEL = "SEMPRE_ELEGIVEL";

	@Id
	private UUID id;

	@Column(nullable = false, unique = true)
	private UUID requestEventId;

	@Column(nullable = false)
	private UUID assignmentId;

	@Column(nullable = false)
	private String result;

	@Column(length = 255)
	private String violatedRules;

	// The violated rules a supervisor may override, and the approved extra hours received (SCRUM-86, ADR 0023); null for
	// the evaluations made before V8
	@Column(length = 255)
	private String overridableRules;

	@Column(length = 255)
	private String approvedExtraMinutes;

	@Column(nullable = false)
	private String engineVersion;

	// The limits it used, in hours (RF23, ADR 0022, ADR 0024); null for the evaluations made before V5, or V6 for the last five
	@Column
	private Integer weeklyLimitProfessional;

	@Column
	private Integer weeklyLimitVolunteer;

	@Column
	private Integer extraLimitProfessional;

	@Column
	private Integer extraLimitVolunteer;

	@Column
	private Integer restAfterVolunteerShift;

	@Column
	private Integer restAfterShortShift;

	@Column
	private Integer restAfterDayShift;

	@Column
	private Integer restAfterNightShift;

	@Column
	private Integer restAfterFullDayShift;

	@Column
	private Integer volunteerShiftLimit;

	@Column(nullable = false)
	private String traceId;

	@Column(nullable = false)
	private Instant createdAt;

	protected Evaluation() {
	}

	@SuppressWarnings("java:S107") // One parameter for each thing an evaluation keeps
	Evaluation(
			UUID id,
			UUID requestEventId,
			UUID assignmentId,
			String result,
			List<String> violatedRules,
			List<String> overridableRules,
			String engineVersion,
			RuleLimits limits,
			ApprovedExtraHours approvedExtraHours,
			String traceId,
			Instant createdAt) {
		this.id = id;
		this.requestEventId = requestEventId;
		this.assignmentId = assignmentId;
		this.result = result;
		this.violatedRules = String.join(",", violatedRules);
		this.overridableRules = String.join(",", overridableRules);
		this.approvedExtraMinutes = approvedExtraHours.text();
		this.engineVersion = engineVersion;
		this.weeklyLimitProfessional = hours(limits.hours().weeklyHours().professional());
		this.weeklyLimitVolunteer = hours(limits.hours().weeklyHours().volunteer());
		this.extraLimitProfessional = hours(limits.hours().extraHours().professional());
		this.extraLimitVolunteer = hours(limits.hours().extraHours().volunteer());
		this.restAfterVolunteerShift = hours(limits.rest().afterVolunteerShift());
		this.restAfterShortShift = hours(limits.rest().afterShortShift());
		this.restAfterDayShift = hours(limits.rest().afterDayShift());
		this.restAfterNightShift = hours(limits.rest().afterNightShift());
		this.restAfterFullDayShift = hours(limits.rest().afterFullDayShift());
		this.volunteerShiftLimit = hours(limits.volunteerShift().limit());
		this.traceId = traceId;
		this.createdAt = createdAt;
	}

	private static int hours(Duration limit) {
		return (int) limit.toHours();
	}
}
