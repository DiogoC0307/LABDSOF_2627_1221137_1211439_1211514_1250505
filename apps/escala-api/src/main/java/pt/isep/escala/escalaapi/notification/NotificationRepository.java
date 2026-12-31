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

	// Newest notification first, up to 50, without the ones the member cleared.
	List<Notification> findTop50ByMemberIdAndClearedAtIsNullOrderByCreatedAtDesc(UUID memberId);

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
	@Query("""
			UPDATE Notification n SET n.readAt = :readAt
			WHERE n.memberId = :memberId AND n.readAt IS NULL AND n.clearedAt IS NULL
			""")
	int markAllRead(UUID memberId, Instant readAt);

	boolean existsByIdAndMemberId(UUID id, UUID memberId);

	boolean existsByMemberIdAndSwapRequestIdAndTypeAndNoteIsNotNull(UUID memberId, UUID swapRequestId,
			NotificationType type);

	@Modifying
	@Query("UPDATE Notification n SET n.readAt = :readAt WHERE n.id = :id AND n.memberId = :memberId AND n.readAt IS NULL")
	int markRead(UUID id, UUID memberId, Instant readAt);

	/**
	 * The member's notifications that ask them something they can still answer (SCRUM-228), as the bell keeps them first;
	 * the confirmations of a shift apart. A cover, until they read it: "Not this time" only marks it as read. An offer
	 * checked again after it was made still counts, as they are not told of it twice (SCRUM-204). An approval, only the
	 * last one asked for that cover.
	 */
	@Query("""
			SELECT n.id FROM Notification n WHERE n.memberId = :memberId AND n.clearedAt IS NULL AND (
			(n.type = pt.isep.escala.escalaapi.notification.NotificationType.COVER_REQUESTED AND n.readAt IS NULL
			  AND EXISTS (SELECT o.id FROM CoverOffer o JOIN CoverRequest r ON r.id = o.coverRequestId
			    WHERE r.id = n.coverRequestId AND o.memberId = n.memberId AND r.startsAt > :now
			    AND r.status IN (pt.isep.escala.escalaapi.piquete.CoverRequest.Status.OPEN,
			      pt.isep.escala.escalaapi.piquete.CoverRequest.Status.AWAITING)
			    AND o.withdrawnReason IS NULL AND o.offeredAt IS NOT NULL
			    AND o.status IN (pt.isep.escala.escalaapi.piquete.CoverOffer.Status.OFFERED,
			      pt.isep.escala.escalaapi.piquete.CoverOffer.Status.CHECKING)))
			OR (n.type = pt.isep.escala.escalaapi.notification.NotificationType.SWAP_REQUESTED
			  AND EXISTS (SELECT s.id FROM SwapRequest s WHERE s.id = n.swapRequestId
			    AND s.status = pt.isep.escala.escalaapi.piquete.SwapRequest.Status.PENDING
			    AND s.requesterStartsAt > :now AND s.colleagueStartsAt > :now
			    AND NOT EXISTS (SELECT c.id FROM SwapCheck c WHERE c.swapRequestId = s.id AND c.result = 'INELIGIBLE'
			      AND c.evaluationState = pt.isep.escala.escalaapi.piquete.Assignment.EvaluationState.EVALUATED)))
			OR (n.type = pt.isep.escala.escalaapi.notification.NotificationType.SWAP_APPROVAL_REQUESTED
			  AND EXISTS (SELECT s.id FROM SwapRequest s WHERE s.id = n.swapRequestId
			    AND s.status = pt.isep.escala.escalaapi.piquete.SwapRequest.Status.AWAITING_APPROVAL
			    AND s.requesterStartsAt > :now AND s.colleagueStartsAt > :now))
			OR (n.type = pt.isep.escala.escalaapi.notification.NotificationType.COVER_APPROVAL_REQUESTED
			  AND EXISTS (SELECT r.id FROM CoverRequest r WHERE r.id = n.coverRequestId AND r.startsAt > :now
			    AND r.status = pt.isep.escala.escalaapi.piquete.CoverRequest.Status.AWAITING)
			  AND NOT EXISTS (SELECT later.id FROM Notification later WHERE later.memberId = n.memberId
			    AND later.type = n.type AND later.coverRequestId = n.coverRequestId AND later.createdAt > n.createdAt)))
			""")
	Set<UUID> findWaitingForAnswer(UUID memberId, Instant now);

	/** The confirmations asked of the member, of shifts that have not ended (SCRUM-228). */
	@Query("""
			SELECT n FROM Notification n WHERE n.memberId = :memberId AND n.clearedAt IS NULL
			AND n.type = pt.isep.escala.escalaapi.notification.NotificationType.SHIFT_CONFIRMATION_REQUESTED
			AND (n.endsAt IS NULL OR n.endsAt > :now)
			""")
	List<Notification> findConfirmationsAsked(UUID memberId, Instant now);

	@Modifying
	@Query("UPDATE Notification n SET n.clearedAt = :clearedAt WHERE n.id = :id AND n.memberId = :memberId")
	int clear(UUID memberId, UUID id, Instant clearedAt);

	@Modifying
	@Query("""
			UPDATE Notification n SET n.clearedAt = :clearedAt
			WHERE n.memberId = :memberId AND n.clearedAt IS NULL AND n.createdAt <= :upTo AND n.id NOT IN :kept
			""")
	int clearAll(UUID memberId, Instant upTo, Collection<UUID> kept, Instant clearedAt);

	@Modifying
	@Query("UPDATE Notification n SET n.clearedAt = NULL WHERE n.memberId = :memberId AND n.clearedAt = :clearedAt")
	int undoClear(UUID memberId, Instant clearedAt);
}
