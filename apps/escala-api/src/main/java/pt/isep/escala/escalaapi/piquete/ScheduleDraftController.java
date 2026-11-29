package pt.isep.escala.escalaapi.piquete;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.auth.SignedInMember;

/**
 * The signed-in supervisor's draft of a week
 * 
 * Read it, save it as it now is, or discard it.
 */
@RestController
@RequestMapping("/api/v1/schedule-drafts")
class ScheduleDraftController {

	private final ScheduleDraftService drafts;

	ScheduleDraftController(ScheduleDraftService drafts) {
		this.drafts = drafts;
	}

	@GetMapping("/{week}")
	ScheduleDraftResponse get(@PathVariable String week, @AuthenticationPrincipal SignedInMember supervisor) {
		return drafts.get(week, supervisor.memberId())
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
	}

	@PutMapping("/{week}")
	ScheduleDraftResponse save(@PathVariable String week, @RequestBody PublicationRequest request,
			@AuthenticationPrincipal SignedInMember supervisor) {
		return drafts.save(week, request, supervisor.memberId());
	}

	@DeleteMapping("/{week}")
	ResponseEntity<Void> discard(@PathVariable String week, @AuthenticationPrincipal SignedInMember supervisor) {
		drafts.discard(week, supervisor.memberId());
		return ResponseEntity.noContent().build();
	}
}
