package pt.isep.escala.escalaapi.extrahours;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.SortedMap;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.piquete.ApprovedExtraHours;

@Component
class ApprovedExtraHoursOfMembers implements ApprovedExtraHours {

	private final ExtraHoursRepository requests;

	ApprovedExtraHoursOfMembers(ExtraHoursRepository requests) {
		this.requests = requests;
	}

	@Override
	@Transactional(readOnly = true)
	public SortedMap<LocalDate, Long> minutesInWeeksOf(UUID memberId, Instant from, Instant to) {
		SortedMap<LocalDate, Long> approved = WeekHours.total(requests.findByMemberIdInAndStatusAndEndsAtAfter(
				List.of(memberId), ExtraHoursRequest.Status.APPROVED, WeekHours.start(WeekHours.mondayOf(from))));
		approved.keySet().retainAll(WeekHours.split(from, to).keySet());
		return approved;
	}
}
