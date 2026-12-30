package pt.isep.escala.escalaapi.extrahours;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.extrahours.ExtraHoursRefused.Refusal;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.ServiceType;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.piquete.ConfirmedShifts;
import pt.isep.escala.escalaapi.piquete.ConfirmedShifts.HeldShift;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

/**
 * A professional registers the extra time they served (SCRUM-84): an extension of one of their shifts, or an off-hours
 * call-out, when it happens or after it. Published shifts stay as they are, and no eligibility rule counts it: approved, it only
 * leaves fewer hours for a direct assignment above the weekly limit (SCRUM-86, ADR 0023).
 */
@Service
class ExtraHoursService {

	static final Duration LONGEST = Duration.ofHours(24);
	static final Duration OLDEST_START = Duration.ofDays(30);

	private static final Logger log = LoggerFactory.getLogger(ExtraHoursService.class);

	private static final String STARTS_AT = "startsAt";
	private static final String ENDS_AT = "endsAt";
	private static final String SLOT_ID = "slotId";
	private static final String REQUIRED = "required";
	private static final String IN_THE_FUTURE = "in_the_future";

	private final ExtraHoursRepository requests;
	private final MemberRepository members;
	private final ConfirmedShifts shifts;
	private final ExtraHoursNotices notices;
	private final Clock clock;

	ExtraHoursService(ExtraHoursRepository requests, MemberRepository members, ConfirmedShifts shifts,
			ExtraHoursNotices notices, Clock clock) {
		this.requests = requests;
		this.members = members;
		this.shifts = shifts;
		this.notices = notices;
		this.clock = clock;
	}

	/** The member's own requests, the newest time first. */
	@Transactional(readOnly = true)
	List<ExtraHoursResponse> mine(UUID memberId) {
		return requests.findByMemberIdOrderByStartsAtDesc(memberId).stream().map(ExtraHoursResponse::of).toList();
	}

	/** Without an end it is still going on, and the supervisors are asked only when the member adds the end (AC7). */
	@Transactional
	ExtraHoursResponse register(UUID memberId, ExtraHoursRegistration registration) {
		Member member = members.findById(memberId).orElseThrow();
		if (member.getServiceType() != ServiceType.PROFESSIONAL) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN);
		}
		requests.lockMember(memberId);
		Instant now = clock.instant();
		ExtraHoursRequest request = read(memberId, registration, now);
		Instant endsAt = toMinute(registration.endsAt());
		if (endsAt == null) {
			checkFree(request, null, now);
		} else {
			finish(request, endsAt, now);
		}
		requests.save(request);
		log.info("extra hours registered id={} kind={} status={}", request.getId(), request.getKind(), request.getStatus());
		return ExtraHoursResponse.of(request);
	}

	@Transactional
	ExtraHoursResponse addEnd(UUID memberId, UUID id, ExtraHoursEnd end) {
		ExtraHoursRequest request = own(memberId, id);
		Instant endsAt = toMinute(end.endsAt());
		if (endsAt == null) {
			throw invalid(ENDS_AT, REQUIRED);
		}
		if (request.getStatus() != ExtraHoursRequest.Status.IN_PROGRESS) {
			if (endsAt.equals(request.getEndsAt())) {
				return ExtraHoursResponse.of(request);
			}
			throw new ExtraHoursRefused(Refusal.NOT_IN_PROGRESS);
		}
		finish(request, endsAt, clock.instant());
		log.info("extra hours ended id={}", id);
		return ExtraHoursResponse.of(request);
	}

	/** The member contests the first rejection, once, with a comment: the supervisors are asked again (AC3). */
	@Transactional
	ExtraHoursResponse contest(UUID memberId, UUID id, ExtraHoursContest contest) {
		ExtraHoursRequest request = own(memberId, id);
		List<InvalidField> errors = new ArrayList<>();
		String comment = RequiredText.read("comment", contest.comment(), errors);
		InvalidRequestException.throwIfAny(errors);
		if (request.getStatus() != ExtraHoursRequest.Status.REJECTED) {
			if (comment.equals(request.getContestComment())) {
				return ExtraHoursResponse.of(request);
			}
			throw new ExtraHoursRefused(Refusal.CANNOT_CONTEST);
		}
		if (blocked(request, request.getEndsAt())) {
			throw new ExtraHoursRefused(Refusal.TIME_TAKEN);
		}
		request.contest(comment, clock.instant());
		notices.askSupervisors(request, NotificationType.EXTRA_HOURS_CONTESTED);
		log.info("extra hours contested id={}", id);
		return ExtraHoursResponse.of(request);
	}

	// The request without its end yet. The start of an extension comes from the shift, never from the member
	private ExtraHoursRequest read(UUID memberId, ExtraHoursRegistration registration, Instant now) {
		List<InvalidField> errors = new ArrayList<>();
		String reason = RequiredText.read("reason", registration.reason(), errors);
		ExtraHoursRequest request = switch (registration.kind()) {
			case EXTENSION -> {
				HeldShift shift = shift(memberId, registration.slotId(), now, errors);
				yield shift == null ? null : ExtraHoursRequest.extension(memberId, shift, reason, now);
			}
			case CALL_OUT -> {
				Instant startsAt = toMinute(registration.startsAt());
				checkStart(STARTS_AT, startsAt, now, errors);
				yield startsAt == null ? null : ExtraHoursRequest.callOut(memberId, startsAt, reason, now);
			}
			case null -> {
				errors.add(new InvalidField("kind", REQUIRED));
				yield null;
			}
		};
		InvalidRequestException.throwIfAny(errors);
		return request;
	}

	private HeldShift shift(UUID memberId, UUID slotId, Instant now, List<InvalidField> errors) {
		if (slotId == null) {
			errors.add(new InvalidField(SLOT_ID, REQUIRED));
			return null;
		}
		HeldShift shift = shifts.onSlot(slotId, memberId).orElse(null);
		if (shift == null) {
			errors.add(new InvalidField(SLOT_ID, "unknown_shift"));
		} else if (shift.endsAt().isAfter(now)) {
			errors.add(new InvalidField(SLOT_ID, "shift_not_ended"));
		} else {
			checkStart(SLOT_ID, shift.endsAt(), now, errors);
		}
		return shift;
	}

	private static void checkStart(String field, Instant startsAt, Instant now, List<InvalidField> errors) {
		if (startsAt == null) {
			errors.add(new InvalidField(field, REQUIRED));
		} else if (startsAt.isAfter(now)) {
			errors.add(new InvalidField(field, IN_THE_FUTURE));
		} else if (startsAt.isBefore(now.minus(OLDEST_START))) {
			errors.add(new InvalidField(field, "too_old"));
		}
	}

	private void finish(ExtraHoursRequest request, Instant endsAt, Instant now) {
		if (!endsAt.isAfter(request.getStartsAt())) {
			throw invalid(ENDS_AT, "ends_before_start");
		}
		if (endsAt.isAfter(now)) {
			throw invalid(ENDS_AT, IN_THE_FUTURE);
		}
		if (endsAt.isAfter(request.getStartsAt().plus(LONGEST))) {
			throw invalid(ENDS_AT, "over_24_hours");
		}
		checkFree(request, endsAt, now);
		request.end(endsAt, now);
		notices.askSupervisors(request, NotificationType.EXTRA_HOURS_REQUESTED);
	}

	// While it is going on only the time until now is known, so a shift later on is not an overlap
	private void checkFree(ExtraHoursRequest request, Instant endsAt, Instant now) {
		String field = endsAt == null ? STARTS_AT : ENDS_AT;
		Instant until = endsAt == null ? now.plusMillis(1) : endsAt;
		if (shifts.overlap(request.getMemberId(), request.getStartsAt(), until)) {
			throw invalid(field, "overlaps_shift");
		}
		if (blocked(request, endsAt)) {
			throw invalid(field, "overlaps_request");
		}
	}

	private boolean blocked(ExtraHoursRequest request, Instant endsAt) {
		return requests.findByMemberIdOrderByStartsAtDesc(request.getMemberId()).stream()
				.filter(other -> !other.getId().equals(request.getId()))
				.anyMatch(other -> other.blocks(request.getStartsAt(), endsAt));
	}

	// Another member's request answers 404, as one that does not exist
	private ExtraHoursRequest own(UUID memberId, UUID id) {
		requests.lockMember(memberId);
		return requests.findWithLockById(id).filter(request -> request.getMemberId().equals(memberId))
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
	}

	private static Instant toMinute(Instant instant) {
		return instant == null ? null : instant.truncatedTo(ChronoUnit.MINUTES);
	}

	private static InvalidRequestException invalid(String field, String code) {
		return new InvalidRequestException(List.of(new InvalidField(field, code)));
	}
}
