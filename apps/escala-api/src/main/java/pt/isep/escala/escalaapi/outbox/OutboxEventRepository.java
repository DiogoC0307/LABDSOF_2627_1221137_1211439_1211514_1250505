package pt.isep.escala.escalaapi.outbox;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import pt.isep.escala.escalaapi.scheduling.JobLock;

public interface OutboxEventRepository extends JpaRepository<OutboxEvent, UUID>, JobLock {

	List<OutboxEvent> findByPublishedAtIsNullOrderByCreatedAtAsc();
}
