package pt.isep.escala.escalaapi.unavailability;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import pt.isep.escala.escalaapi.scheduling.JobLock;

interface UnavailabilityMessageRepository extends JpaRepository<UnavailabilityMessage, UUID>, JobLock {

	/**
	 * For the worker's answer, which stores the whole row, with the free text it has read: it waits for a member who is
	 * discarding or confirming, and they wait for it, so it never brings back a text already deleted (RNF09).
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	Optional<UnavailabilityMessage> findWithLockById(UUID id);

	Optional<UnavailabilityMessage> findByIdAndMemberId(UUID id, UUID memberId);

	long countByMemberIdAndCreatedAtAfter(UUID memberId, Instant after);

	Optional<UnavailabilityMessage> findFirstByMemberIdAndCreatedAtAfterOrderByCreatedAtAsc(UUID memberId, Instant after);

	List<UnavailabilityMessage> findByFreeTextIsNotNullAndCreatedAtLessThanEqual(Instant cutoff);
}
