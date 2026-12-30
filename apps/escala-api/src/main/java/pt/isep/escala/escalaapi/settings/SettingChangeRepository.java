package pt.isep.escala.escalaapi.settings;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface SettingChangeRepository extends JpaRepository<SettingChange, UUID> {

	List<SettingChange> findAllByOrderByChangedAtDescSettingAsc();
}
