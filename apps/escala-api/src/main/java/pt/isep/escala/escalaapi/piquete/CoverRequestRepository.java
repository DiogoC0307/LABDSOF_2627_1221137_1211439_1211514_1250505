package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface CoverRequestRepository extends JpaRepository<CoverRequest, UUID> {

	Optional<CoverRequest> findBySlotIdAndStatus(UUID slotId, CoverRequest.Status status);

	List<CoverRequest> findByStatus(CoverRequest.Status status);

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
