package pt.isep.escala.escalaapi.unavailability;

import java.time.Instant;
import java.util.UUID;

/**
 * A member declared a period they cannot come, by the form or from a free-text message (SCRUM-64, SCRUM-75).
 * Published in the transaction that stores it, so what depends on the member's facts changes with it: a cover offer
 * made before is withdrawn (SCRUM-73, ADR 0021). Who and when only, never the source or a reason (09).
 */
public record UnavailabilityDeclared(UUID memberId, Instant startsAt, Instant endsAt) {
}
