package pt.isep.escala.escalaapi.scheduling;

import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * For a scheduled job that only one copy of escala-api may run at a time (SCRUM-215): prod can have two. The job's
 * repository extends this, and the job asks for the lock before it reads anything, inside its own transaction.
 */
public interface JobLock {

	/**
	 * Takes the job's lock without waiting. False when another copy is running the job: this one leaves it for its next
	 * run. PostgreSQL gives the lock back when the transaction ends, also when the copy stops halfway.
	 */
	@Query(value = "SELECT pg_try_advisory_xact_lock(hashtext(:job))", nativeQuery = true)
	boolean tryLock(@Param("job") String job);
}
