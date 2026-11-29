package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;
import tools.jackson.databind.ObjectMapper;

/**
 * The week each supervisor is building, saved on the server as they edit it
 *
 * A draft is the week as the supervisor would publish it, checked as a publication is, so a saved draft can always be
 * sent as it is
 */
@Service
class ScheduleDraftService {

	private static final String WEEK = "week";

	private static final Logger log = LoggerFactory.getLogger(ScheduleDraftService.class);

	private final ScheduleDraftRepository drafts;
	private final WeekPublicationService publications;
	private final ObjectMapper objectMapper;
	private final Clock clock;

	ScheduleDraftService(ScheduleDraftRepository drafts, WeekPublicationService publications, ObjectMapper objectMapper,
			Clock clock) {
		this.drafts = drafts;
		this.publications = publications;
		this.objectMapper = objectMapper;
		this.clock = clock;
	}

	@Transactional(readOnly = true)
	Optional<ScheduleDraftResponse> get(String week, UUID supervisorId) {
		checkWeek(week);
		return drafts.findByWeekAndSupervisorId(week, supervisorId).map(this::response);
	}

	/** 
	 * Saves the week as the supervisor now has it
	 * */
	@Transactional
	ScheduleDraftResponse save(String week, PublicationRequest request, UUID supervisorId) {
		checkWeek(week);
		publications.validate(request);
		if (!request.week().equals(week)) {
			throw new InvalidRequestException(List.of(new InvalidField(WEEK, "not_path_week")));
		}

		String plan = objectMapper.writeValueAsString(request);
		Instant now = clock.instant();
		ScheduleDraft saved = drafts.findByWeekAndSupervisorId(week, supervisorId)
				.map(existing -> {
					existing.replace(plan, now);
					return existing;
				})
				.orElseGet(() -> drafts.save(new ScheduleDraft(UUID.randomUUID(), week, supervisorId, plan, now)));
		log.info("schedule draft saved week={} shifts={}", week, request.shifts().size());
		return response(saved);
	}

	/** 
	 * Discards the draft for the given week
	 */
	@Transactional
	void discard(String week, UUID supervisorId) {
		checkWeek(week);
		if (drafts.deleteDraft(week, supervisorId) > 0) {
			log.info("schedule draft discarded week={}", week);
		}
	}

	private ScheduleDraftResponse response(ScheduleDraft draft) {
		PublicationRequest plan = objectMapper.readValue(draft.getPlan(), PublicationRequest.class);
		return new ScheduleDraftResponse(draft.getWeek(), plan.shifts(), draft.getUpdatedAt());
	}

	private static void checkWeek(String week) {
		try {
			IsoWeek.parse(week);
		} catch (IllegalArgumentException e) {
			throw new InvalidRequestException(List.of(new InvalidField(WEEK, "invalid_week")));
		}
	}
}
