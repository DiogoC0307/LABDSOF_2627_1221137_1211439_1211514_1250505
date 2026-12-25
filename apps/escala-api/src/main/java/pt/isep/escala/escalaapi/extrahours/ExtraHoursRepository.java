package pt.isep.escala.escalaapi.extrahours;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface ExtraHoursRepository extends JpaRepository<ExtraHoursRequest, UUID> {

	List<ExtraHoursRequest> findByMemberIdOrderByStartsAtDesc(UUID memberId);

	/** The oldest time first. A supervisor never decides their own (AC9), so theirs are left out. */
	List<ExtraHoursRequest> findByStatusInAndMemberIdNotOrderByStartsAt(Collection<ExtraHoursRequest.Status> statuses,
			UUID supervisorId);

	/** The last ones a supervisor decided, the newest decision first. */
	@Query("""
			SELECT r FROM ExtraHoursRequest r WHERE r.memberId <> :supervisorId
			AND r.status IN (APPROVED, REJECTED, REJECTED_AGAIN)
			ORDER BY COALESCE(r.decidedAt, r.rejectedAt) DESC LIMIT 20""")
	List<ExtraHoursRequest> findLastDecided(UUID supervisorId);

	List<ExtraHoursRequest> findByMemberIdInAndStatusAndEndsAtAfter(Collection<UUID> memberIds,
			ExtraHoursRequest.Status status, Instant after);

	/** Two supervisors who decide at once, or a decision and a contest, go one after the other (RNF05). */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	Optional<ExtraHoursRequest> findWithLockById(UUID id);

	/** A member's registrations go one after the other, so two sent at once cannot both take the same time. */
	@Query(value = "SELECT id FROM member WHERE id = :memberId FOR NO KEY UPDATE", nativeQuery = true)
	UUID lockMember(UUID memberId);
}
