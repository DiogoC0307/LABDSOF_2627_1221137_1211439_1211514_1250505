package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

/**
 * The supervisor approves or rejects a cover a member accepted, when the corps requires it (SCRUM-74 AC4, RN11). An
 * approval fills the request as an acceptance does without approval (SCRUM-73), and only if the member is still free:
 * no unavailability and no other shift at that time since they accepted (RNF04), and the rules accept them with the
 * shifts they have now (SCRUM-204). A rejection sends the request back to the other free and qualified members asked
 * (UC05 3a). Deciding twice has one effect (RNF05).
 */
@Service
class CoverApprovalService {

	/** A cover request as the supervisor reads it before deciding. Names only, never contacts. */
	record CoverView(UUID id, String status, SlotRole role, Instant startsAt, Instant endsAt, String vacatedMemberName,
			UUID awaitingMemberId, String awaitingMemberName, Instant awaitingSince, String rejectionReason,
			Instant decidedAt) {
	}

	private static final Logger log = LoggerFactory.getLogger(CoverApprovalService.class);

	private final CoverRequestRepository requests;
	private final CoverOfferRepository offers;
	private final SlotRepository slots;
	private final AssignmentRepository assignments;
	private final MemberRepository members;
	private final UnavailabilityPeriods unavailabilities;
	private final CoverRequestService covers;
	private final CoverAcceptService accepts;
	private final CorpsSettingsService settings;
	private final Notifications notifications;
	private final Clock clock;

	@SuppressWarnings("java:S107") // The requests, offers, slots, shifts, members, periods, alerts and corps settings
	CoverApprovalService(CoverRequestRepository requests, CoverOfferRepository offers, SlotRepository slots,
			AssignmentRepository assignments, MemberRepository members, UnavailabilityPeriods unavailabilities,
			CoverRequestService covers, CoverAcceptService accepts, CorpsSettingsService settings,
			Notifications notifications, Clock clock) {
		this.requests = requests;
		this.offers = offers;
		this.slots = slots;
		this.assignments = assignments;
		this.members = members;
		this.unavailabilities = unavailabilities;
		this.covers = covers;
		this.accepts = accepts;
		this.settings = settings;
		this.notifications = notifications;
		this.clock = clock;
	}

	/** The request with who accepted it, for the supervisor's Approve and Reject. 404 when there is no such request. */
	@Transactional(readOnly = true)
	CoverView get(UUID id) {
		return view(requests.findById(id).orElseThrow(CoverAcceptService.NotAsked::new));
	}

	/**
	 * Approves the acceptance waiting for the supervisor: the member now holds the slot, and the member who couldn't
	 * come, the others asked and the supervisors are told it is covered. When their shifts near this one changed since the
	 * check, they are checked again first, and the approval waits for the answer (409, SCRUM-204).
	 */
	@Transactional(noRollbackFor = CoverAcceptService.CheckBlocked.class)
	CoverAcceptService.Accepted approve(UUID supervisorId, UUID id) {
		offers.findAwaitingMember(id).ifPresent(member -> offers.holdRequests(id, member));
		CoverRequest request = requests.findById(id).orElseThrow(CoverAcceptService.NotAsked::new);
		approver(supervisorId, request);
		if (request.getStatus() == CoverRequest.Status.FILLED && supervisorId.equals(request.getDecidedBy())) {
			return accepts.accepted(request);
		}
		// Also when a publication from before SCRUM-205 left it waiting for a slot that has its member
		if (!request.isAwaiting() || !accepts.holders(request).isEmpty()) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.NOT_AWAITING, null);
		}
		Instant now = clock.instant();
		if (!now.isBefore(request.getStartsAt())) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.CLOSED, null);
		}
		UUID memberId = request.getAwaitingMemberId();
		offers.holdOffersOf(memberId);
		CoverOffer offer = offers.findByCoverRequestIdAndMemberId(id, memberId).orElseThrow();
		CoverOffer.Withdrawal changed = changedSince(request, memberId);
		if (changed != null) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.NO_LONGER_ELIGIBLE, changed);
		}
		String refusal = covers.checkAgainIfShiftsChanged(request, offer) ? AssignmentBlock.CHECK_PENDING : offer.refusal();
		if (refusal != null) {
			throw new CoverAcceptService.CheckBlocked(refusal);
		}
		if (requests.approve(id, memberId, supervisorId, now, CoverRequest.Status.AWAITING,
				CoverRequest.Status.FILLED) == 0) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.NOT_AWAITING, null);
		}

		// The update cleared what was read: read the request and the offer again
		request = requests.findById(id).orElseThrow();
		offer = offers.findById(offer.getId()).orElseThrow();
		slots.findById(request.getSlotId()).orElseThrow().covered();
		Assignment assignment = assignments.save(Assignment.ofCover(request, offer, now));
		covers.withdraw(memberId, request.getStartsAt(), request.getEndsAt(), CoverOffer.Withdrawal.ON_DUTY);
		covers.tellFilled(request);
		tell(memberId, NotificationType.COVER_APPROVED, request, null);
		log.info("cover approved coverRequestId={} assignmentId={} supervisorId={}", request.getId(),
				assignment.getId(), supervisorId);
		return new CoverAcceptService.Accepted(request.getId(), request.getSlotId(), request.getPiqueteId(),
				assignment.getId(), request.getRole(), request.getStartsAt(), request.getEndsAt(), request.getFilledAt());
	}

	/**
	 * Rejects the acceptance waiting for the supervisor, with a reason: the member who accepted is told, and the
	 * request goes back to the other members asked (UC05 3a). With {@code memberId}, only that member's acceptance is
	 * rejected: a late retry after another member accepted does not reject the new one.
	 */
	@Transactional
	CoverView reject(UUID supervisorId, UUID id, String reason, UUID memberId) {
		String text = reason(reason);
		CoverRequest request = requests.findById(id).orElseThrow(CoverAcceptService.NotAsked::new);
		approver(supervisorId, request);
		if (memberId != null && !memberId.equals(request.getAwaitingMemberId())) {
			return rejectedBefore(request, memberId);
		}
		if (request.isOpen() && supervisorId.equals(request.getDecidedBy()) && text.equals(request.getRejectionReason())) {
			return view(request);
		}
		UUID awaiting = request.getAwaitingMemberId();
		Instant now = clock.instant();
		if (!request.rejected(supervisorId, text, now)) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.NOT_AWAITING, null);
		}
		offers.findByCoverRequestIdAndMemberId(id, awaiting).ifPresent(offer -> offer.rejected(now));
		tell(awaiting, NotificationType.COVER_REJECTED, request, text);
		covers.reoffer(request);
		log.info("cover rejected coverRequestId={} supervisorId={}", request.getId(), supervisorId);
		return view(request);
	}

	/** The supervisor's reason, without the spaces around it: required, at most 500 characters (400). */
	static String reason(String reason) {
		String text = reason == null ? "" : reason.strip();
		if (text.isEmpty()) {
			throw new InvalidRequestException(List.of(new InvalidField("reason", "required")));
		}
		if (text.length() > SwapRequestService.MAX_REASON) {
			throw new InvalidRequestException(List.of(new InvalidField("reason", "too_long")));
		}
		return text;
	}

	// The member named is no longer the one waiting: their acceptance was already rejected (200, RNF05), or there is
	// nothing of theirs to reject (409)
	private CoverView rejectedBefore(CoverRequest request, UUID memberId) {
		boolean rejected = offers.findByCoverRequestIdAndMemberId(request.getId(), memberId)
				.map(offer -> offer.getWithdrawnReason() == CoverOffer.Withdrawal.REJECTED).orElse(false);
		if (!rejected) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.NOT_AWAITING, null);
		}
		return view(request);
	}

	// RNF04: the member declared an unavailability, or took another shift, at that time since they accepted
	private CoverOffer.Withdrawal changedSince(CoverRequest request, UUID memberId) {
		if (!unavailabilities.overlapping(memberId, request.getStartsAt(), request.getEndsAt()).isEmpty()) {
			return CoverOffer.Withdrawal.UNAVAILABLE;
		}
		boolean onDuty = !assignments.findByMemberIdAndStatusAndStartsAtBeforeAndEndsAtAfter(memberId,
				Assignment.Status.CONFIRMED, request.getEndsAt(), request.getStartsAt()).isEmpty();
		return onDuty ? CoverOffer.Withdrawal.ON_DUTY : null;
	}

	// Someone who may approve (RN11), and not the member who couldn't come nor the one who accepted. 403 otherwise.
	private void approver(UUID supervisorId, CoverRequest request) {
		Member supervisor = members.findById(supervisorId).orElse(null);
		if (!settings.canApprove(supervisor) || supervisorId.equals(request.getVacatedMemberId())
				|| supervisorId.equals(request.getAwaitingMemberId())) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN);
		}
	}

	private void tell(UUID memberId, NotificationType type, CoverRequest request, String note) {
		notifications.coverDecision(memberId, type, CoverRequestService.week(request), request.getPiqueteId(),
				request.getStartsAt(), request.getEndsAt(), request.getId(), request.getRole().name(), note);
	}

	private CoverView view(CoverRequest request) {
		return new CoverView(request.getId(), request.getStatus().name(), request.getRole(), request.getStartsAt(),
				request.getEndsAt(), name(request.getVacatedMemberId()), request.getAwaitingMemberId(),
				name(request.getAwaitingMemberId()), request.getAwaitingSince(), request.getRejectionReason(),
				request.getDecidedAt());
	}

	private String name(UUID memberId) {
		return memberId == null ? null : members.findById(memberId).map(Member::getFullName).orElse("Unknown member");
	}
}
