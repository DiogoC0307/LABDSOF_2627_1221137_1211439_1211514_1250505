package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * The supervisor confirms an assignment only when its evaluation is ELIGIBLE and newer than the last change to the
 * slot or the member (SCRUM-79). Otherwise the slot is left as it is.
 */
@Service
class AssignmentConfirmService {

	private final AssignmentRepository assignments;
	private final AssignmentConfirmationRepository confirmations;
	private final Clock clock;

	AssignmentConfirmService(AssignmentRepository assignments, AssignmentConfirmationRepository confirmations,
			Clock clock) {
		this.assignments = assignments;
		this.confirmations = confirmations;
		this.clock = clock;
	}

	@Transactional
	Confirmed confirm(UUID supervisorId, UUID assignmentId) {
		Assignment assignment = assignments.findById(assignmentId)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
		if (assignment.getStatus() == Assignment.Status.CANCELLED) {
			throw new Blocked(AssignmentBlock.OUTDATED);
		}
		String blocked = AssignmentBlock.refusal(assignment);
		if (blocked != null) {
			throw new Blocked(blocked);
		}
		Instant now = clock.instant();
		if (assignment.getStatus() != Assignment.Status.CONFIRMED) {
			assignment.confirm(now);
		}
		String engine = assignment.getEngineVersion() == null ? "" : assignment.getEngineVersion();
		AssignmentConfirmation audit = confirmations.save(new AssignmentConfirmation(UUID.randomUUID(), assignment.getId(),
				assignment.getEvaluationEventId(), engine, supervisorId, now));
		return new Confirmed(assignment.getId(), assignment.getStatus().name(), audit.getEvaluationId(),
				audit.getEngineVersion());
	}

	record Confirmed(UUID assignmentId, String status, UUID evaluationId, String engineVersion) {
	}

	/** The confirmation is refused. The message is "Check pending", a rule template, or the outdated sentence. */
	static final class Blocked extends RuntimeException {

		Blocked(String message) {
			super(message);
		}
	}
}
