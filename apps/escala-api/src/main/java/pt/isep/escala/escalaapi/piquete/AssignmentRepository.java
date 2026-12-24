package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface AssignmentRepository extends JpaRepository<Assignment, UUID> {

	List<Assignment> findByPublicationId(UUID publicationId);

	long countByPublicationIdAndEvaluationState(UUID publicationId, Assignment.EvaluationState state);

	List<Assignment> findByPiqueteIdInAndStatus(Collection<UUID> piqueteIds, Assignment.Status status);

	List<Assignment> findBySlotIdAndStatus(UUID slotId, Assignment.Status status);

	List<Assignment> findByStatusAndEndsAtAfter(Assignment.Status status, Instant after);

	List<Assignment> findByMemberIdAndStatusAndStartsAtBeforeAndEndsAtAfter(UUID memberId, Assignment.Status status,
			Instant to, Instant from);

	/** The member's confirmed shifts that the check of a slot from start to end needs (see {@link OtherShiftsWindow}). */
	default List<ConfirmedShift> confirmedNear(UUID memberId, Instant start, Instant end) {
		return confirmedBetween(memberId, OtherShiftsWindow.from(start), OtherShiftsWindow.to(end));
	}

	@Query("""
			SELECT new pt.isep.escala.escalaapi.piquete.ConfirmedShift(
				a.id, a.piqueteId, p.dutyDate, a.startsAt, a.endsAt, p.period)
			FROM Assignment a JOIN Piquete p ON p.id = a.piqueteId
			WHERE a.memberId = :memberId AND a.status = pt.isep.escala.escalaapi.piquete.Assignment.Status.CONFIRMED
				AND a.startsAt < :to AND a.endsAt > :from
			""")
	List<ConfirmedShift> confirmedBetween(UUID memberId, Instant from, Instant to);
}
