package pt.isep.escala.escalaapi.limits;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface HourLimitSettingsRepository extends JpaRepository<HourLimitSettings, Integer> {

	/** Two admins who save at the same time go one after the other, so the history has the right old value. */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("SELECT settings FROM HourLimitSettings settings")
	HourLimitSettings lock();
}
