package pt.isep.escala.escalaapi.piquete;

import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * A swap the API will not ask for (SCRUM-68): Spring Boot's JSON error fields, plus {@code message} (the sentence the
 * app shows), {@code errors: [{field, code}]} and {@code refusalDetail} (the exact reason as a code, SCRUM-199). The
 * message is one of the fixed sentences, never a value from the request. It comes before the general database handler
 * (logging/RequestErrorLogging), so that a swap decided meanwhile answers 409, not 500.
 */
@Order(Ordered.HIGHEST_PRECEDENCE)
@RestControllerAdvice(assignableTypes = SwapController.class)
class SwapRefusals {

	static final class SwapRefusal extends RuntimeException {

		private final String field;
		private final String code;
		private final transient RefusalDetail detail;

		SwapRefusal(String field, String code, String message) {
			this(field, code, message, RefusalDetail.of(code));
		}

		SwapRefusal(String field, String code, String message, RefusalDetail detail) {
			super(message);
			this.field = field;
			this.code = code;
			this.detail = detail;
		}

		/** The swap can no longer be changed; {@code why} says which of the reasons it is. */
		static SwapRefusal closed(String why, String message) {
			return new SwapRefusal("id", "already_closed", message, RefusalDetail.of(why));
		}

		static SwapRefusal notWaiting() {
			return closed("not_waiting", "This swap is no longer waiting for approval.");
		}

		static SwapRefusal shiftsChanged() {
			return closed("shifts_changed", "This swap can't be done: the shifts have changed.");
		}

		RefusalDetail detail() {
			return detail;
		}
	}

	@ExceptionHandler(SwapRefusal.class)
	ResponseEntity<Map<String, Object>> refused(SwapRefusal refusal, HttpServletRequest request) {
		Map<String, Object> body = body(refusal.getMessage(), refusal.detail, request);
		body.put("errors", List.of(Map.of("field", refusal.field, "code", refusal.code)));
		return conflict(body);
	}

	/** The supervisor approved, and the checks are being asked again: the swap keeps waiting for them (SCRUM-229). */
	static final class CheckPending extends RuntimeException {

		CheckPending() {
			super(AssignmentBlock.CHECK_PENDING);
		}
	}

	/** Without errors, as the approval of a cover answers it: the app keeps Approve and says to try again. */
	@ExceptionHandler(CheckPending.class)
	ResponseEntity<Map<String, Object>> checkPending(CheckPending pending, HttpServletRequest request) {
		return conflict(body(pending.getMessage(), RefusalDetail.CHECK_PENDING, request));
	}

	private static Map<String, Object> body(String message, RefusalDetail detail, HttpServletRequest request) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("timestamp", Instant.now().toString());
		body.put("status", HttpStatus.CONFLICT.value());
		body.put("error", HttpStatus.CONFLICT.getReasonPhrase());
		body.put("path", request.getRequestURI());
		body.put("message", message);
		body.put("refusalDetail", detail);
		return body;
	}

	private static ResponseEntity<Map<String, Object>> conflict(Map<String, Object> body) {
		return ResponseEntity.status(HttpStatus.CONFLICT).contentType(MediaType.APPLICATION_JSON).body(body);
	}

	/** An approval and a rejection sent at once (SCRUM-74, RNF05): the second one finds the swap already decided. */
	@ExceptionHandler(org.springframework.orm.ObjectOptimisticLockingFailureException.class)
	ResponseEntity<Map<String, Object>> decidedMeanwhile(HttpServletRequest request) {
		return refused(SwapRefusal.notWaiting(), request);
	}

	/** The colleague agreed, and the swap stays pending until a current eligible evaluation arrives (SCRUM-79). */
	static final class SwapAwaiting extends RuntimeException {

		private final transient SwapResponse swap;

		SwapAwaiting(SwapResponse swap) {
			super(AssignmentBlock.CHECK_PENDING);
			this.swap = swap;
		}

		SwapResponse swap() {
			return swap;
		}
	}

	@ExceptionHandler(SwapAwaiting.class)
	ResponseEntity<SwapResponse> awaiting(SwapAwaiting awaiting) {
		return ResponseEntity.accepted().body(awaiting.swap());
	}
}
