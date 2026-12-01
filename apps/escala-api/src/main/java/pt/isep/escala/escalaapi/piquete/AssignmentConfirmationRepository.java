package pt.isep.escala.escalaapi.piquete;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface AssignmentConfirmationRepository extends JpaRepository<AssignmentConfirmation, UUID> {
}
