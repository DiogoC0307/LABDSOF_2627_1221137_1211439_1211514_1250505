package pt.isep.escala.escalaapi.piquete;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

interface PiqueteRepository extends JpaRepository<Piquete, UUID> {

	/** The piquetes from {@code from} to {@code to}, both included, in date order. */
	List<Piquete> findByDutyDateBetweenOrderByDutyDateAsc(LocalDate from, LocalDate to);

	/**
	 * Reads the slots of piquetes already read in this transaction, all in one query instead of one for each piquete
	 * (SCRUM-190). Apart from the query above, because joined to it they would change the order of a day's shifts.
	 */
	@Query("SELECT piquete FROM Piquete piquete LEFT JOIN FETCH piquete.slots WHERE piquete IN :piquetes")
	List<Piquete> readSlotsOf(List<Piquete> piquetes);
}
