package pt.isep.escala.escalaapi.settings;

import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pt.isep.escala.escalaapi.auth.SignedInMember;

/**
 * The corps' settings (SCRUM-74). The supervisor and the admin read them; only the admin changes them (403 otherwise,
 * in SecurityConfig) and reads who changed them.
 */
@RestController
@RequestMapping("/api/v1/corps-settings")
class CorpsSettingsController {

	private final CorpsSettingsService settings;

	CorpsSettingsController(CorpsSettingsService settings) {
		this.settings = settings;
	}

	@GetMapping
	CorpsSettingsResponse get() {
		return settings.get();
	}

	@PutMapping
	CorpsSettingsResponse change(@RequestBody CorpsSettingsChange change, @AuthenticationPrincipal SignedInMember admin) {
		return settings.change(admin.memberId(), change);
	}

	@GetMapping("/history")
	List<SettingChangeResponse> history() {
		return settings.history();
	}
}
