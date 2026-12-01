package pt.isep.escala.escalaapi.piquete;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface SwapCheckRepository extends JpaRepository<SwapCheck, UUID> {

	boolean existsBySwapRequestId(UUID swapRequestId);

	List<SwapCheck> findBySwapRequestId(UUID swapRequestId);
}
