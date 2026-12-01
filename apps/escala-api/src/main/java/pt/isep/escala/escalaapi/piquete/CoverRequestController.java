package pt.isep.escala.escalaapi.piquete;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pt.isep.escala.escalaapi.auth.SignedInMember;

/**
 * A member asked to cover a slot accepts it in one tap (SCRUM-73, ADR 0021). The member comes from the token, never
 * from the request (T-03). 200 with what they now hold; 404 when they were not asked for this request; 409 with a code
 * (already_filled, closed, no_longer_eligible and its reason) when it cannot be theirs.
 */
@RestController
@RequestMapping("/api/v1/cover-requests")
class CoverRequestController {

	private final CoverAcceptService service;

	CoverRequestController(CoverAcceptService service) {
		this.service = service;
	}

	@PostMapping("/{id}/accept")
	CoverAcceptService.Accepted accept(@PathVariable UUID id, @AuthenticationPrincipal SignedInMember member) {
		return service.accept(id, member.memberId());
	}

	@ExceptionHandler(CoverAcceptService.NotAsked.class)
	ResponseEntity<Map<String, Object>> notAsked(HttpServletRequest request) {
		return ResponseEntity.status(HttpStatus.NOT_FOUND).contentType(MediaType.APPLICATION_JSON)
				.body(body(HttpStatus.NOT_FOUND, request));
	}

	@ExceptionHandler(CoverAcceptService.CheckBlocked.class)
	ResponseEntity<Map<String, Object>> blocked(CoverAcceptService.CheckBlocked blocked, HttpServletRequest request) {
		Map<String, Object> body = body(HttpStatus.CONFLICT, request);
		body.put("message", blocked.getMessage());
		return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(body);
	}

	// With the code and the reason the PWA shows
	@ExceptionHandler(CoverAcceptService.Refused.class)
	ResponseEntity<Map<String, Object>> refused(CoverAcceptService.Refused refused, HttpServletRequest request) {
		Map<String, Object> body = body(HttpStatus.CONFLICT, request);
		body.put("code", refused.refusal().code());
		body.put("reason", refused.reason() == null ? null : refused.reason().name());
		return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(body);
	}

	// Spring Boot's error fields, the same body as every other error (SCRUM-88)
	private static Map<String, Object> body(HttpStatus status, HttpServletRequest request) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("timestamp", Instant.now().toString());
		body.put("status", status.value());
		body.put("error", status.getReasonPhrase());
		body.put("path", request.getRequestURI());
		return body;
	}
}
