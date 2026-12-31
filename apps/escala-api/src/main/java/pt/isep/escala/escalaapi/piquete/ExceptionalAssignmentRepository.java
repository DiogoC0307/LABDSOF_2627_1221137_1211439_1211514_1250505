package pt.isep.escala.escalaapi.piquete;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface ExceptionalAssignmentRepository extends JpaRepository<ExceptionalAssignment, UUID> {

	Optional<ExceptionalAssignment> findByCoverRequestId(UUID coverRequestId);

	List<ExceptionalAssignment> findBySlotIdIn(Collection<UUID> slotIds);

	/** Those of these members who are still on that slot, at the same times. */
	@Query("""
			SELECT made FROM ExceptionalAssignment made WHERE made.memberId IN :memberIds
			AND EXISTS (SELECT held.id FROM Assignment held WHERE held.memberId = made.memberId AND held.slotId = made.slotId
			AND held.startsAt = made.startsAt AND held.endsAt = made.endsAt
			AND held.status = pt.isep.escala.escalaapi.piquete.Assignment.Status.CONFIRMED)
			""")
	List<ExceptionalAssignment> findStillHeldBy(Collection<UUID> memberIds);
}
