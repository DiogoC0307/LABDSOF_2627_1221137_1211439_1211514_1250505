package pt.isep.escala.escalaapi.extrahours;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.extrahours.ExtraHoursRefused.Refusal;
import pt.isep.escala.escalaapi.limits.CurrentHourLimits;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.piquete.IsoWeek;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

/**
 * Any supervisor of the corps approves or rejects extra hours, whatever their rank, except their own (SCRUM-84 AC2,
 * AC9). Approving above the corps' weekly limit of extra hours is allowed: the supervisor is only warned.
 */
@Service
class ExtraHoursDecisionService {

	private static final Logger log = LoggerFactory.getLogger(ExtraHoursDecisionService.class);

	private final ExtraHoursRepository requests;
	private final MemberRepository members;
	private final CurrentHourLimits limits;
	private final ExtraHoursNotices notices;
	private final Clock clock;

	ExtraHoursDecisionService(ExtraHoursRepository requests, MemberRepository members, CurrentHourLimits limits,
			ExtraHoursNotices notices, Clock clock) {
		this.requests = requests;
		this.members = members;
		this.limits = limits;
		this.notices = notices;
		this.clock = clock;
	}

	/** The requests waiting for a decision, and the last ones decided; never the supervisor's own. */
	@Transactional(readOnly = true)
	ExtraHoursReviews reviews(UUID supervisorId) {
		List<ExtraHoursRequest> toDecide = requests.findByStatusInAndMemberIdNotOrderByStartsAt(
				EnumSet.of(ExtraHoursRequest.Status.WAITING, ExtraHoursRequest.Status.CONTESTED), supervisorId);
		return new ExtraHoursReviews(views(toDecide), views(requests.findLastDecided(supervisorId)));
	}

	@Transactional
	ExtraHoursReview approve(UUID supervisorId, UUID id, ExtraHoursApproval approval) {
		List<InvalidField> errors = new ArrayList<>();
		requireVersion(approval.version(), errors);
		InvalidRequestException.throwIfAny(errors);
		ExtraHoursRequest request = toDecide(supervisorId, id);
		if (request.isWaiting() && request.getVersion() == approval.version()) {
			request.approve(supervisorId, clock.instant());
			notices.tellMember(request, NotificationType.EXTRA_HOURS_APPROVED, null);
			log.info("extra hours approved id={} supervisorId={}", id, supervisorId);
		} else if (!request.wasApprovedBy(supervisorId)) {
			throw new ExtraHoursRefused(Refusal.NOT_WAITING);
		}
		return stored(request);
	}

	/** The first rejection can be contested by the member; one of a contested request is final (AC3, AC4). */
	@Transactional
	ExtraHoursReview reject(UUID supervisorId, UUID id, ExtraHoursRejection rejection) {
		List<InvalidField> errors = new ArrayList<>();
		requireVersion(rejection.version(), errors);
		String reason = RequiredText.read("reason", rejection.reason(), errors);
		InvalidRequestException.throwIfAny(errors);
		ExtraHoursRequest request = toDecide(supervisorId, id);
		if (request.isWaiting() && request.getVersion() == rejection.version()) {
			request.reject(supervisorId, reason, clock.instant());
			notices.tellMember(request, request.getStatus() == ExtraHoursRequest.Status.REJECTED
					? NotificationType.EXTRA_HOURS_REJECTED : NotificationType.EXTRA_HOURS_REJECTED_AGAIN, reason);
			log.info("extra hours rejected id={} status={} supervisorId={}", id, request.getStatus(), supervisorId);
		} else if (!request.wasRejectedBy(supervisorId, reason)) {
			throw new ExtraHoursRefused(Refusal.NOT_WAITING);
		}
		return stored(request);
	}

	// One still in progress was not sent to the supervisors yet, so for them it does not exist
	private ExtraHoursRequest toDecide(UUID supervisorId, UUID id) {
		ExtraHoursRequest request = requests.findWithLockById(id)
				.filter(found -> found.getStatus() != ExtraHoursRequest.Status.IN_PROGRESS)
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
		if (request.getMemberId().equals(supervisorId)) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN);
		}
		return request;
	}

	// The answer carries the version after the decision, which the database write sets
	private ExtraHoursReview stored(ExtraHoursRequest request) {
		requests.flush();
		return views(List.of(request)).getFirst();
	}

	private List<ExtraHoursReview> views(List<ExtraHoursRequest> all) {
		if (all.isEmpty()) {
			return List.of();
		}
		List<UUID> memberIds = all.stream().map(ExtraHoursRequest::getMemberId).distinct().toList();
		Map<UUID, String> names = members.findAllById(memberIds).stream()
				.collect(Collectors.toMap(Member::getId, Member::getFullName));
		Instant earliest = all.stream().map(request -> WeekHours.start(WeekHours.mondayOf(request.getStartsAt())))
				.min(Instant::compareTo).orElseThrow();
		List<ExtraHoursRequest> approved = requests.findByMemberIdInAndStatusAndEndsAtAfter(memberIds,
				ExtraHoursRequest.Status.APPROVED, earliest);
		int limitHours = limits.current().extraHours().professional();
		return all.stream()
				.map(request -> new ExtraHoursReview(names.get(request.getMemberId()), request.getVersion(),
						ExtraHoursResponse.of(request), weeks(request, approved, limitHours)))
				.toList();
	}

	private static List<WeekExtraHours> weeks(ExtraHoursRequest request, List<ExtraHoursRequest> approved,
			int limitHours) {
		Map<LocalDate, Long> alreadyApproved = approved.stream()
				.filter(other -> other.getMemberId().equals(request.getMemberId()) && !other.getId().equals(request.getId()))
				.flatMap(other -> WeekHours.split(other.getStartsAt(), other.getEndsAt()).entrySet().stream())
				.collect(Collectors.groupingBy(Map.Entry::getKey, Collectors.summingLong(Map.Entry::getValue)));
		return WeekHours.split(request.getStartsAt(), request.getEndsAt()).entrySet().stream()
				.map(week -> {
					long others = alreadyApproved.getOrDefault(week.getKey(), 0L);
					return new WeekExtraHours(new IsoWeek(week.getKey()).label(), others, week.getValue(), limitHours,
							others + week.getValue() > limitHours * 60L);
				})
				.toList();
	}

	private static void requireVersion(Long version, List<InvalidField> errors) {
		if (version == null) {
			errors.add(new InvalidField("version", "required"));
		}
	}
}
