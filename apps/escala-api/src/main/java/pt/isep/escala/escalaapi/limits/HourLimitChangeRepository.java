package pt.isep.escala.escalaapi.limits;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface HourLimitChangeRepository extends JpaRepository<HourLimitChange, UUID> {

	List<HourLimitChange> findAllByOrderByChangedAtDescLimitNameAsc();

	Optional<HourLimitChange> findFirstByLimitNameInOrderByChangedAtDesc(Collection<LimitName> limits);
}
