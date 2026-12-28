package pt.isep.escala.escalaapi.limits;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface HourLimitChangeRepository extends JpaRepository<HourLimitChange, UUID> {

	List<HourLimitChange> findAllByOrderByChangedAtDescLimitNameAsc();
}
