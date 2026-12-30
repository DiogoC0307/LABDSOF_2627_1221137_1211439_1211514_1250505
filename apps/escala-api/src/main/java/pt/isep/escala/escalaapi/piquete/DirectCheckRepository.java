package pt.isep.escala.escalaapi.piquete;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface DirectCheckRepository extends JpaRepository<DirectCheck, UUID> {

	List<DirectCheck> findByCoverRequestId(UUID coverRequestId);
}
