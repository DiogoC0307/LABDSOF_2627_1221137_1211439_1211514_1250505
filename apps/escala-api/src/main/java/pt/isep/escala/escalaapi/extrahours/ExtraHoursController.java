package pt.isep.escala.escalaapi.extrahours;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import pt.isep.escala.escalaapi.auth.SignedInMember;

/**
 * Extra hours (SCRUM-84): a professional registers them, and a supervisor decides. The member and the supervisor come
 * from the token, never from the request (T-03). The role is checked in SecurityConfig; the services check that the
 * member is a professional and that a supervisor never decides their own.
 */
@RestController
@RequestMapping("/api/v1/extra-hours")
class ExtraHoursController {

	private final ExtraHoursService service;
	private final ExtraHoursDecisionService decisions;

	ExtraHoursController(ExtraHoursService service, ExtraHoursDecisionService decisions) {
		this.service = service;
		this.decisions = decisions;
	}

	@GetMapping
	List<ExtraHoursResponse> mine(@AuthenticationPrincipal SignedInMember member) {
		return service.mine(member.memberId());
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	ExtraHoursResponse register(@RequestBody ExtraHoursRegistration registration,
			@AuthenticationPrincipal SignedInMember member) {
		return service.register(member.memberId(), registration);
	}

	@PostMapping("/{id}/end")
	ExtraHoursResponse addEnd(@PathVariable UUID id, @RequestBody ExtraHoursEnd end,
			@AuthenticationPrincipal SignedInMember member) {
		return service.addEnd(member.memberId(), id, end);
	}

	@PostMapping("/{id}/contest")
	ExtraHoursResponse contest(@PathVariable UUID id, @RequestBody ExtraHoursContest contest,
			@AuthenticationPrincipal SignedInMember member) {
		return service.contest(member.memberId(), id, contest);
	}

	@GetMapping("/reviews")
	ExtraHoursReviews reviews(@AuthenticationPrincipal SignedInMember supervisor) {
		return decisions.reviews(supervisor.memberId());
	}

	@PostMapping("/{id}/approve")
	ExtraHoursReview approve(@PathVariable UUID id, @RequestBody ExtraHoursApproval approval,
			@AuthenticationPrincipal SignedInMember supervisor) {
		return decisions.approve(supervisor.memberId(), id, approval);
	}

	@PostMapping("/{id}/reject")
	ExtraHoursReview reject(@PathVariable UUID id, @RequestBody ExtraHoursRejection rejection,
			@AuthenticationPrincipal SignedInMember supervisor) {
		return decisions.reject(supervisor.memberId(), id, rejection);
	}

	// Spring Boot's error fields, the same body as every other error (SCRUM-88), and the code the PWA turns into words
	@ExceptionHandler(ExtraHoursRefused.class)
	ResponseEntity<Map<String, Object>> refused(ExtraHoursRefused refused, HttpServletRequest request) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("timestamp", Instant.now().toString());
		body.put("status", HttpStatus.CONFLICT.value());
		body.put("error", HttpStatus.CONFLICT.getReasonPhrase());
		body.put("path", request.getRequestURI());
		body.put("code", refused.refusal().code());
		return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(body);
	}
}
