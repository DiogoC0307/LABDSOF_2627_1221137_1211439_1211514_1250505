package pt.isep.escala.escalaapi.piquete;

import java.util.List;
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
}
