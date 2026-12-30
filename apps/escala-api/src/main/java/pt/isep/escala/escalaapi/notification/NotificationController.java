package pt.isep.escala.escalaapi.notification;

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
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.auth.SignedInMember;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

// Members Notifications API. 
@RestController
@RequestMapping("/api/v1/notifications")
class NotificationController {

	/** Clears up to the newest notification the member saw: its createdAt, as the list gave it (SCRUM-228). */
	record ClearAll(Instant upTo) {
	}

	/** The moment of a clear, which undoes it (SCRUM-228). */
	record Cleared(Instant clearedAt) {
	}

	private final Notifications notifications;
	private final NotificationClearing clearing;

	NotificationController(Notifications notifications, NotificationClearing clearing) {
		this.notifications = notifications;
		this.clearing = clearing;
	}

	// The newest first, at most 50.
	@GetMapping
	List<NotificationResponse> mine(@AuthenticationPrincipal SignedInMember member) {
		return notifications.mine(member.memberId());
	}

	// Marks every notification of the member as read, when they open the list.
	@PostMapping("/read")
	ResponseEntity<Void> markAllRead(@AuthenticationPrincipal SignedInMember member) {
		notifications.markAllRead(member.memberId());
		return ResponseEntity.noContent().build();
	}

	// Marks one of the member's own notifications as read; 404 when it is not theirs.
	@PostMapping("/{id}/read")
	ResponseEntity<Void> markRead(@AuthenticationPrincipal SignedInMember member, @PathVariable UUID id) {
		if (!notifications.markRead(member.memberId(), id)) {
			throw new ResponseStatusException(HttpStatus.NOT_FOUND);
		}
		return ResponseEntity.noContent().build();
	}

	// Clears one of the member's own notifications; 404 when it is not theirs, 409 while it needs their answer.
	@PostMapping("/{id}/clear")
	Cleared clear(@AuthenticationPrincipal SignedInMember member, @PathVariable UUID id) {
		return clearing.clear(member.memberId(), id).map(Cleared::new)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
	}

	// Clears every notification of the member up to the newest they saw, except those that need their answer.
	@PostMapping("/clear")
	Cleared clearAll(@AuthenticationPrincipal SignedInMember member, @RequestBody ClearAll seen) {
		return new Cleared(clearing.clearAll(member.memberId(), required("upTo", seen.upTo())));
	}

	// Undoes one clear, of one notification or of all.
	@PostMapping("/clear/undo")
	ResponseEntity<Void> undoClear(@AuthenticationPrincipal SignedInMember member, @RequestBody Cleared cleared) {
		clearing.undo(member.memberId(), required("clearedAt", cleared.clearedAt()));
		return ResponseEntity.noContent().build();
	}

	private static Instant required(String field, Instant value) {
		if (value == null) {
			throw new InvalidRequestException(List.of(new InvalidField(field, "required")));
		}
		return value;
	}

	// Spring Boot's error fields, as every other error (SCRUM-88), with the sentence to show and a code
	@ExceptionHandler(NotificationClearing.NeedsAnswer.class)
	ResponseEntity<Map<String, Object>> needsAnswer(NotificationClearing.NeedsAnswer refused,
			HttpServletRequest request) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("timestamp", Instant.now().toString());
		body.put("status", HttpStatus.CONFLICT.value());
		body.put("error", HttpStatus.CONFLICT.getReasonPhrase());
		body.put("path", request.getRequestURI());
		body.put("message", refused.getMessage());
		body.put("errors", List.of(new InvalidField("id", "needs_answer")));
		return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(body);
	}
}
