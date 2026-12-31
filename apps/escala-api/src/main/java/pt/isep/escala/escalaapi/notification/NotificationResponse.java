package pt.isep.escala.escalaapi.notification;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.UUID;

/**
 * A notification as GET /api/v1/notifications answers it
 */
record NotificationResponse(
		UUID id,
		NotificationType type,
		String week,
		UUID shiftId,
		Instant startsAt,
		Instant endsAt,
		Instant previousStartsAt,
		Instant previousEndsAt,
		Integer shiftCount,
		UUID coverRequestId,
		String role,
		String reason,
		UUID slotId,
		@JsonInclude(JsonInclude.Include.NON_NULL) String presenceStatus,
		UUID swapRequestId,
		String counterpartRole,
		@JsonInclude(JsonInclude.Include.NON_NULL) UUID extraHoursId,
		@JsonInclude(JsonInclude.Include.NON_NULL) String note,
		@JsonInclude(JsonInclude.Include.NON_NULL) CoverOverload overload,
		Instant createdAt,
		boolean read,
		boolean needsAnswer) {
}
