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
import pt.isep.escala.escalaapi.piquete.AssignmentConfirmService.Blocked;
import pt.isep.escala.escalaapi.piquete.AssignmentConfirmService.Confirmed;

/** Confirm one assignment once a current eligible evaluation exists (SCRUM-79). Supervisor only. */
@RestController
@RequestMapping("/api/v1/assignments")
class AssignmentConfirmController {

	private final AssignmentConfirmService confirmations;

	AssignmentConfirmController(AssignmentConfirmService confirmations) {
		this.confirmations = confirmations;
	}

	@PostMapping("/{id}/confirm")
	Confirmed confirm(@PathVariable UUID id, @AuthenticationPrincipal SignedInMember member) {
		return confirmations.confirm(member.memberId(), id);
	}

	@ExceptionHandler(Blocked.class)
	ResponseEntity<Map<String, Object>> blocked(Blocked blocked, HttpServletRequest request) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("timestamp", Instant.now().toString());
		body.put("status", HttpStatus.CONFLICT.value());
		body.put("error", HttpStatus.CONFLICT.getReasonPhrase());
		body.put("path", request.getRequestURI());
		body.put("message", blocked.getMessage());
		body.put("rules", blocked.rules());
		body.put("engineVersion", blocked.engineVersion());
		return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(body);
	}
}
