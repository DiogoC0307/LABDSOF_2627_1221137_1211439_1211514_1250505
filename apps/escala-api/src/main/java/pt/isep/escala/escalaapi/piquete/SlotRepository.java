package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import pt.isep.escala.escalaapi.scheduling.JobLock;

interface SlotRepository extends JpaRepository<Slot, UUID>, JobLock {

	Optional<Slot> findByAssignmentId(UUID assignmentId);

	/** The slots whose shift starts after {@code from} and at or before {@code to}: the reminder jobs' window (SCRUM-172). */
	List<Slot> findByShiftStartsAtAfterAndShiftStartsAtLessThanEqual(Instant from, Instant to);
}
