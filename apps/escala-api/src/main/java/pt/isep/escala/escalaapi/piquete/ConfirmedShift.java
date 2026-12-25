package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/** A shift a member is confirmed on, with the day and period of its piquete (the period is null on one from before V7). */
record ConfirmedShift(UUID assignmentId, UUID piqueteId, LocalDate dutyDate, Instant startsAt, Instant endsAt,
		ShiftPeriod period) {

	AvaliacaoPedidaFactory.Shift shift() {
		return new AvaliacaoPedidaFactory.Shift(startsAt, endsAt, period);
	}
}
