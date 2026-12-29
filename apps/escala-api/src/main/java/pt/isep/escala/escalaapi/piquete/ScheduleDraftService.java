package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.IsoFields;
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
	private final WeekPublicationRepository published;
	private final ObjectMapper objectMapper;
	private final Clock clock;

	ScheduleDraftService(ScheduleDraftRepository drafts, WeekPublicationService publications,
			WeekPublicationRepository published, ObjectMapper objectMapper, Clock clock) {
		this.drafts = drafts;
		this.publications = publications;
		this.published = published;
		this.objectMapper = objectMapper;
		this.clock = clock;
	}

	/**
	 * The supervisor's draft of the week, unless they published the week after they last saved it: the draft is then
	 * what members see, and there is nothing left to show
	 */
	@Transactional(readOnly = true)
	Optional<ScheduleDraftResponse> get(String week, UUID supervisorId) {
		String isoWeek = checkWeek(week);
		return drafts.findByWeekAndSupervisorId(isoWeek, supervisorId)
				.filter(draft -> !published.existsByWeekAndRequestedByAndStatusAndCreatedAtGreaterThanEqual(isoWeek,
						supervisorId, WeekPublication.Status.PUBLISHED, draft.getUpdatedAt()))
				.map(this::response);
	}

	/** 
	 * Saves the week as the supervisor now has it
	 * */
	@Transactional
	ScheduleDraftResponse save(String week, PublicationRequest request, UUID supervisorId) {
		String isoWeek = checkWeek(week);
		publications.validate(request);
		if (!request.week().equals(isoWeek)) {
			throw new InvalidRequestException(List.of(new InvalidField(WEEK, "not_path_week")));
		}

		String plan = objectMapper.writeValueAsString(request);
		Instant now = clock.instant();
		ScheduleDraft saved = drafts.findByWeekAndSupervisorId(isoWeek, supervisorId)
				.map(existing -> {
					existing.replace(plan, now);
					return existing;
				})
				.orElseGet(() -> drafts.save(new ScheduleDraft(UUID.randomUUID(), isoWeek, supervisorId, plan, now)));
		log.info("schedule draft saved week={} shifts={}", isoWeek, request.shifts().size());
		return response(saved);
	}

	/** 
	 * Discards the draft for the given week
	 */
	@Transactional
	void discard(String week, UUID supervisorId) {
		String isoWeek = checkWeek(week);
		if (drafts.deleteDraft(isoWeek, supervisorId) > 0) {
			log.info("schedule draft discarded week={}", isoWeek);
		}
	}

	private ScheduleDraftResponse response(ScheduleDraft draft) {
		PublicationRequest plan = objectMapper.readValue(draft.getPlan(), PublicationRequest.class);
		return new ScheduleDraftResponse(draft.getWeek(), plan.shifts(), plan.seen(), draft.getUpdatedAt());
	}

	/**
	 * The week as "2026-W49", written from the week it parses to and never copied from the request, so it is safe to
	 * store and to log
	 */
	private static String checkWeek(String week) {
		try {
			LocalDate monday = IsoWeek.parse(week).monday();
			return "%d-W%02d".formatted(monday.get(IsoFields.WEEK_BASED_YEAR), monday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		} catch (IllegalArgumentException e) {
			throw new InvalidRequestException(List.of(new InvalidField(WEEK, "invalid_week")));
		}
	}
}
