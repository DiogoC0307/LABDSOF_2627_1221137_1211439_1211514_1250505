package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import pt.isep.escala.escalaapi.scheduling.JobLock;

interface CoverRequestRepository extends JpaRepository<CoverRequest, UUID>, JobLock {

	Optional<CoverRequest> findBySlotIdAndStatus(UUID slotId, CoverRequest.Status status);

	/** SCRUM-83: the covers a member gave in [from, to). */
	long countByFilledByMemberIdAndStatusAndFilledAtGreaterThanEqualAndFilledAtLessThan(UUID memberId,
			CoverRequest.Status status, Instant from, Instant to);

	/** SCRUM-83: every cover filled in [from, to). */
	long countByStatusAndFilledAtGreaterThanEqualAndFilledAtLessThan(CoverRequest.Status status, Instant from,
			Instant to);

	/** SCRUM-82: the covers a member gave, filled since then. */
	long countByFilledByMemberIdAndStatusAndFilledAtGreaterThanEqual(UUID memberId, CoverRequest.Status status,
			Instant since);

	/** SCRUM-82: the covers a member received (their slot was filled by someone else), filled since then. */
	long countByVacatedMemberIdAndStatusAndFilledAtGreaterThanEqual(UUID memberId, CoverRequest.Status status,
			Instant since);

	List<CoverRequest> findByStatus(CoverRequest.Status status);

	/** Holds the request until the end of the transaction, so that its direct checks are asked once (SCRUM-86). */
	@Query(value = "SELECT id FROM cover_request WHERE id = :id FOR NO KEY UPDATE", nativeQuery = true)
	Optional<UUID> hold(@Param("id") UUID id);

	/** The requests a supervisor was alerted about, not started nor taken, for these slots (SCRUM-86). */
	@Query("""
			SELECT request FROM CoverRequest request WHERE request.slotId IN :slotIds AND request.escalation IS NOT NULL
			AND request.status = pt.isep.escala.escalaapi.piquete.CoverRequest.Status.OPEN AND request.startsAt > :now
			""")
	List<CoverRequest> findAlerted(@Param("slotIds") Collection<UUID> slotIds, @Param("now") Instant now);

	/** SCRUM-205: the requests in these states for any of these slots. */
	List<CoverRequest> findBySlotIdInAndStatusIn(Collection<UUID> slotIds, Collection<CoverRequest.Status> statuses);

	/**
	 * A member accepts and the corps requires approval (SCRUM-74 AC4): the OPEN request waits for the supervisor, in one
	 * statement as for {@link #fill}, so of two members accepting at once only the first waits. 1 when this member's
	 * acceptance was stored, 0 otherwise.
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("update CoverRequest r set r.status = :awaiting, r.awaitingMemberId = :member, r.awaitingSince = :at, "
			+ "r.version = r.version + 1 where r.id = :id and r.status = :open")
	int await(@Param("id") UUID id, @Param("member") UUID memberId, @Param("at") Instant at,
			@Param("open") CoverRequest.Status open, @Param("awaiting") CoverRequest.Status awaiting);

	/**
	 * The supervisor approves (SCRUM-74): the AWAITING request is filled by the member who accepted, in one statement,
	 * so an approval and a rejection sent at once have one effect (RNF05). 1 when it was filled, 0 otherwise.
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("update CoverRequest r set r.status = :filled, r.filledByMemberId = r.awaitingMemberId, r.filledAt = :at, "
			+ "r.awaitingMemberId = null, r.awaitingSince = null, r.decidedBy = :supervisor, r.decidedAt = :at, "
			+ "r.version = r.version + 1 where r.id = :id and r.status = :awaiting and r.awaitingMemberId = :member")
	int approve(@Param("id") UUID id, @Param("member") UUID memberId, @Param("supervisor") UUID supervisorId,
			@Param("at") Instant at, @Param("awaiting") CoverRequest.Status awaiting,
			@Param("filled") CoverRequest.Status filled);

	/**
	 * Fills an OPEN request in one statement (SCRUM-73 AC2, ADR 0021): of two members accepting at once, the second
	 * waits for the first's row lock and then finds the request no longer OPEN. 1 when this member filled it, 0 otherwise.
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("update CoverRequest r set r.status = :filled, r.filledByMemberId = :member, r.filledAt = :at, "
			+ "r.version = r.version + 1 where r.id = :id and r.status = :open")
	int fill(@Param("id") UUID id, @Param("member") UUID memberId, @Param("at") Instant at,
			@Param("open") CoverRequest.Status open, @Param("filled") CoverRequest.Status filled);
}
