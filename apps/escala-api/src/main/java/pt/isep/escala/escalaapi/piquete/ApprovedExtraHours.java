package pt.isep.escala.escalaapi.piquete;

import java.time.Instant;
import java.time.LocalDate;
import java.util.SortedMap;
import java.util.UUID;

/** The extra hours already approved for a member (SCRUM-84), which each check sends to the worker (SCRUM-86, ADR 0023). */
@FunctionalInterface
public interface ApprovedExtraHours {

	/** The minutes approved in each week the time touches, by its Monday in Lisbon; a week with none is left out. */
	SortedMap<LocalDate, Long> minutesInWeeksOf(UUID memberId, Instant from, Instant to);
}
