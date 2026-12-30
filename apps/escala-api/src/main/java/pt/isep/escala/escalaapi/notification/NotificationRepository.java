package pt.isep.escala.escalaapi.notification;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface NotificationRepository extends JpaRepository<Notification, UUID> {

	// Newest notification first, up to 50.
	List<Notification> findTop50ByMemberIdOrderByCreatedAtDesc(UUID memberId);

	/** The slot the member holds now on each of those shifts, and its presence: shift, slot, presence. */
	@Query("""
			SELECT a.piqueteId, s.id, s.presenceStatus FROM Assignment a JOIN Slot s ON s.id = a.slotId
			WHERE a.memberId = :memberId AND a.piqueteId IN :shiftIds
			AND a.status = pt.isep.escala.escalaapi.piquete.Assignment.Status.CONFIRMED
			""")
	List<Object[]> findSlotsHeld(UUID memberId, Collection<UUID> shiftIds);

	/** When and why the member left each of those slots, the first time first: slot, moment, reason (SCRUM-218). */
	@Query("""
			SELECT r.slotId, r.openedAt, r.reason FROM CoverRequest r
			WHERE r.vacatedMemberId = :memberId AND r.slotId IN :slotIds ORDER BY r.openedAt
			""")
	List<Object[]> findSlotsLeft(UUID memberId, Collection<UUID> slotIds);

	/** Which of those swaps ended because one of their shifts changed: REJECTED, by nobody (SCRUM-206). */
	@Query("""
			SELECT s.id FROM SwapRequest s WHERE s.id IN :swapIds AND s.decidedBy IS NULL
			AND s.status = pt.isep.escala.escalaapi.piquete.SwapRequest.Status.REJECTED
			""")
	Set<UUID> findSwapsEndedByShiftChange(Collection<UUID> swapIds);

	@Modifying
	@Query("UPDATE Notification n SET n.readAt = :readAt WHERE n.memberId = :memberId AND n.readAt IS NULL")
	int markAllRead(UUID memberId, Instant readAt);

	boolean existsByIdAndMemberId(UUID id, UUID memberId);

	boolean existsByMemberIdAndSwapRequestIdAndTypeAndNoteIsNotNull(UUID memberId, UUID swapRequestId,
			NotificationType type);

	@Modifying
	@Query("UPDATE Notification n SET n.readAt = :readAt WHERE n.id = :id AND n.memberId = :memberId AND n.readAt IS NULL")
	int markRead(UUID id, UUID memberId, Instant readAt);
}
