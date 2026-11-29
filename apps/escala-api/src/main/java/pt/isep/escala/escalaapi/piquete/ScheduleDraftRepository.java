package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface ScheduleDraftRepository extends JpaRepository<ScheduleDraft, UUID> {

	Optional<ScheduleDraft> findByWeekAndSupervisorId(String week, UUID supervisorId);

	@Modifying
	@Query("DELETE FROM ScheduleDraft d WHERE d.week = :week AND d.supervisorId = :supervisorId")
	int deleteDraft(String week, UUID supervisorId);

	@Modifying
	@Query("DELETE FROM ScheduleDraft d WHERE d.week = :week AND d.supervisorId = :supervisorId AND d.updatedAt <= :asOf")
	int deletePublishedDraft(String week, UUID supervisorId, Instant asOf);
}
