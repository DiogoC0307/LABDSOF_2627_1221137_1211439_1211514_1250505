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
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import pt.isep.escala.escalaapi.auth.SignedInMember;

/**
 * A member asked to cover a slot accepts it in one tap (SCRUM-73, ADR 0021). The member comes from the token, never
 * from the request (T-03). 200 with what they now hold; 404 when they were not asked for this request; 409 with a code
 * (already_filled, closed, no_longer_eligible and its reason) when it cannot be theirs. When the corps requires the
 * supervisor's approval (SCRUM-74), the acceptance answers 202 and waits; a supervisor who may approve reads the request,
 * approves it or rejects it with a reason.
 */
@RestController
@RequestMapping("/api/v1/cover-requests")
class CoverRequestController {

	private final CoverAcceptService service;
	private final CoverApprovalService approvals;

	CoverRequestController(CoverAcceptService service, CoverApprovalService approvals) {
		this.service = service;
		this.approvals = approvals;
	}

	@PostMapping("/{id}/accept")
	ResponseEntity<CoverAcceptService.Outcome> accept(@PathVariable UUID id,
			@AuthenticationPrincipal SignedInMember member) {
		CoverAcceptService.Outcome outcome = service.accept(id, member.memberId());
		HttpStatus status = outcome instanceof CoverAcceptService.Awaiting ? HttpStatus.ACCEPTED : HttpStatus.OK;
		return ResponseEntity.status(status).body(outcome);
	}

	@GetMapping("/{id}")
	CoverApprovalService.CoverView get(@PathVariable UUID id) {
		return approvals.get(id);
	}

	@PostMapping("/{id}/approve")
	CoverAcceptService.Accepted approve(@PathVariable UUID id, @AuthenticationPrincipal SignedInMember supervisor) {
		return approvals.approve(supervisor.memberId(), id);
	}

	@PostMapping("/{id}/reject")
	CoverApprovalService.CoverView reject(@PathVariable UUID id, @RequestBody(required = false) Rejection rejection,
			@AuthenticationPrincipal SignedInMember supervisor) {
		return rejection == null ? approvals.reject(supervisor.memberId(), id, null, null)
				: approvals.reject(supervisor.memberId(), id, rejection.reason(), rejection.memberId());
	}

	// An approval and a rejection sent at once (RNF05): the second finds the request already decided
	@ExceptionHandler(org.springframework.orm.ObjectOptimisticLockingFailureException.class)
	ResponseEntity<Map<String, Object>> decidedMeanwhile(HttpServletRequest request) {
		Map<String, Object> body = body(HttpStatus.CONFLICT, request);
		body.put("code", CoverAcceptService.Refusal.NOT_AWAITING.code());
		body.put("reason", null);
		return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(body);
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
