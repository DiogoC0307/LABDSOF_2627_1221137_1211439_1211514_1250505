package pt.isep.escala.escalaapi.limits;

import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pt.isep.escala.escalaapi.auth.SignedInMember;
import tools.jackson.databind.JsonNode;

/**
 * The corps' hour limits (SCRUM-177) and minimum rest (SCRUM-203). Only the admin reads and changes them: the role is
 * checked in SecurityConfig.
 */
@RestController
@RequestMapping("/api/v1/hour-limits")
class HourLimitsController {

	private final HourLimitsService service;

	HourLimitsController(HourLimitsService service) {
		this.service = service;
	}

	@GetMapping
	HourLimitsResponse get() {
		return service.get();
	}

	@PutMapping
	HourLimitsResponse change(@RequestBody JsonNode request, @AuthenticationPrincipal SignedInMember admin) {
		return service.change(request, admin.memberId());
	}

	@GetMapping("/history")
	List<HourLimitChangeResponse> history() {
		return service.history();
	}
}
