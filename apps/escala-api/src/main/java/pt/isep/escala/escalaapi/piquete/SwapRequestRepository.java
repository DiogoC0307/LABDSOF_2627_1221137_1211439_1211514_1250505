package pt.isep.escala.escalaapi.piquete;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface SwapRequestRepository extends JpaRepository<SwapRequest, UUID> {

	boolean existsByRequesterAssignmentIdAndColleagueAssignmentIdAndStatus(UUID requesterAssignmentId,
			UUID colleagueAssignmentId, SwapRequest.Status status);

	@Query("""
			SELECT request FROM SwapRequest request
			WHERE request.requesterId = :memberId OR request.colleagueId = :memberId
			ORDER BY request.createdAt DESC
			""")
	List<SwapRequest> findInvolving(UUID memberId);

	/** Swaps not decided yet in which one of the two shifts is held by one of these assignments. */
	@Query("""
			SELECT request FROM SwapRequest request
			WHERE request.status IN (PENDING, AWAITING_APPROVAL)
			AND (request.requesterAssignmentId IN :assignments OR request.colleagueAssignmentId IN :assignments)
			""")
	List<SwapRequest> findWaitingOn(Collection<UUID> assignments);

	/** Holds the request until the end of the transaction: an accept and the worker's two answers go one at a time. */
	@Query(value = "SELECT id FROM swap_request WHERE id = :id FOR UPDATE", nativeQuery = true)
	Optional<UUID> lock(UUID id);
}
