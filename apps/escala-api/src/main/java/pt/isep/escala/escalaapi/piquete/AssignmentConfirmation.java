package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** The evaluation that allowed an assignment to be confirmed (SCRUM-79, RF23). */
@Entity
@Table(name = "assignment_confirmation")
class AssignmentConfirmation {

	@Id
	private UUID id;

	@Column(nullable = false)
	private UUID assignmentId;

	private UUID evaluationId;

	@Column(nullable = false, length = 64)
	private String engineVersion;

	@Column(nullable = false)
	private UUID confirmedBy;

	@Column(nullable = false)
	private Instant confirmedAt;

	protected AssignmentConfirmation() {
	}

	AssignmentConfirmation(UUID id, UUID assignmentId, UUID evaluationId, String engineVersion, UUID confirmedBy,
			Instant confirmedAt) {
		this.id = id;
		this.assignmentId = assignmentId;
		this.evaluationId = evaluationId;
		this.engineVersion = engineVersion;
		this.confirmedBy = confirmedBy;
		this.confirmedAt = confirmedAt;
	}

	UUID getAssignmentId() {
		return assignmentId;
	}

	UUID getEvaluationId() {
		return evaluationId;
	}

	String getEngineVersion() {
		return engineVersion;
	}
}
