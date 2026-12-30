package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.metrics.EvaluationMetrics;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

/**
 * A supervisor assigns a member directly to a slot nobody covered, always with a reason (SCRUM-86, ADR 0023). The member
 * passed every rule, or fails only rules the worker says can be overridden and the supervisor confirms it. Whoever is
 * stored first has the slot: a member who accepts, or another supervisor (ADR 0021). It needs no approval even when the
 * corps requires one for covers, as a supervisor is already deciding.
 */
@Service
class DirectAssignmentService {

	private static final String REQUIRED = "required";

	private static final Logger log = LoggerFactory.getLogger(DirectAssignmentService.class);

	private final CoverRequestRepository requests;
	private final CoverOfferRepository offers;
	private final SlotRepository slots;
	private final AssignmentRepository assignments;
	private final ExceptionalAssignmentRepository records;
	private final DirectCheckService checks;
	private final CoverRequestService covers;
	private final CoverAcceptService accepts;
	private final Notifications notifications;
	private final EvaluationMetrics metrics;
	private final Clock clock;

	@SuppressWarnings("java:S107") // The request, offers, slot, assignment and record, the checks, the alerts and metrics
	DirectAssignmentService(CoverRequestRepository requests, CoverOfferRepository offers, SlotRepository slots,
			AssignmentRepository assignments, ExceptionalAssignmentRepository records, DirectCheckService checks,
			CoverRequestService covers, CoverAcceptService accepts, Notifications notifications, EvaluationMetrics metrics,
			Clock clock) {
		this.requests = requests;
		this.offers = offers;
		this.slots = slots;
		this.assignments = assignments;
		this.records = records;
		this.checks = checks;
		this.covers = covers;
		this.accepts = accepts;
		this.notifications = notifications;
		this.metrics = metrics;
		this.clock = clock;
	}

	// A refusal keeps the checks it asked for
	@Transactional(noRollbackFor = CoverAcceptService.Refused.class)
	CoverAcceptService.Accepted assign(UUID supervisorId, UUID coverRequestId, DirectAssignmentRequest wanted) {
		String reason = valid(wanted);
		UUID memberId = wanted.memberId();
		if (supervisorId.equals(memberId)) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN);
		}
		// As an acceptance does, before anything is read
		offers.holdRequests(coverRequestId, memberId);
		offers.holdOffersOf(memberId);
		CoverRequest request = requests.findById(coverRequestId).orElseThrow(CoverAcceptService.NotAsked::new);
		if (records.findByCoverRequestId(coverRequestId).filter(made -> made.isBy(supervisorId, memberId)).isPresent()) {
			return accepts.accepted(request);
		}
		checks.refuseUnlessAlerted(request);
		if (!accepts.holders(request).isEmpty()) {
			// Left open by a publication from before SCRUM-205: the slot has its member
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.ALREADY_FILLED, null);
		}
		DirectCheck check = checks.current(request, memberId, wanted.checkId());
		refuseUnlessAllowed(check, wanted);
		Instant now = clock.instant();
		if (requests.fill(coverRequestId, memberId, now, CoverRequest.Status.OPEN, CoverRequest.Status.FILLED) == 0) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.ALREADY_FILLED, null);
		}

		// The update cleared what was read: read the request again
		request = requests.findById(coverRequestId).orElseThrow();
		offers.findByCoverRequestIdAndMemberId(coverRequestId, memberId)
				.ifPresent(offer -> offer.withdraw(CoverOffer.Withdrawal.ON_DUTY, now));
		slots.findById(request.getSlotId()).orElseThrow().covered();
		Assignment assignment = assignments.save(Assignment.direct(request, check, now));
		records.save(new ExceptionalAssignment(request, check, reason, supervisorId, now));
		covers.withdraw(memberId, request.getStartsAt(), request.getEndsAt(), CoverOffer.Withdrawal.ON_DUTY);
		covers.tellFilled(request);
		notifications.coverDecision(memberId, NotificationType.COVER_ASSIGNED, CoverRequestService.week(request),
				request.getPiqueteId(), request.getStartsAt(), request.getEndsAt(), request.getId(), request.getRole().name(),
				reason);
		metrics.assignedDirectly();
		// Never the reason; the rules overridden are in the record (T-07)
		log.info("cover assigned directly coverRequestId={} assignmentId={} supervisorId={}", request.getId(),
				assignment.getId(), supervisorId);
		return accepts.accepted(request);
	}

	private static String valid(DirectAssignmentRequest wanted) {
		String reason = CoverApprovalService.reason(wanted.reason());
		List<InvalidField> errors = new ArrayList<>();
		if (wanted.memberId() == null) {
			errors.add(new InvalidField("memberId", REQUIRED));
		}
		if (wanted.checkId() == null) {
			errors.add(new InvalidField("checkId", REQUIRED));
		}
		InvalidRequestException.throwIfAny(errors);
		return reason;
	}

	private static void refuseUnlessAllowed(DirectCheck check, DirectAssignmentRequest wanted) {
		switch (check.getResult()) {
			case PENDING, NOT_CHECKED ->
					throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.NOT_CHECKED, null);
			case INELIGIBLE -> throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.NOT_ELIGIBLE, null);
			case OVERRIDABLE -> {
				if (!Boolean.TRUE.equals(wanted.overrideConfirmed())) {
					throw new InvalidRequestException(List.of(new InvalidField("overrideConfirmed", REQUIRED)));
				}
			}
			case ELIGIBLE -> {
				// Passed every rule
			}
		}
	}
}
