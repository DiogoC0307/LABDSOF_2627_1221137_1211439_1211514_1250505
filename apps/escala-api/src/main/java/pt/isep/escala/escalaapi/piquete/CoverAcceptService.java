package pt.isep.escala.escalaapi.piquete;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;

/**
 * Accepting a cover request in one tap (SCRUM-73, ADR 0021). The answer is given at once (200): the member was already
 * checked by the eligibility rules when they were asked, and an offer whose facts changed since then was withdrawn
 * (CoverRequestService.withdraw), so no rule runs here. Of two members accepting at once, only the first stored answer
 * fills the request; the other gets 409 already_filled and is told the slot is covered. A member whose shifts near this
 * one changed since the check is checked again and waits for the answer (409, SCRUM-204).
 *
 * <p>When the corps requires the supervisor's approval (SCRUM-74 AC4), the first acceptance stored makes the request
 * wait for the supervisor instead (202): nothing is assigned until they approve (CoverApprovalService).
 */
@Service
class CoverAcceptService {

	/** Why an accept is refused (409); the PWA shows the reason (UC03 step 3b). */
	enum Refusal {
		ALREADY_FILLED("already_filled"),
		CLOSED("closed"),
		NO_LONGER_ELIGIBLE("no_longer_eligible"),
		/** Another member's acceptance waits for the supervisor (SCRUM-74). */
		AWAITING_APPROVAL("awaiting_approval"),
		/** The supervisor decides on a request that is not waiting for them (SCRUM-74). */
		NOT_AWAITING("not_awaiting"),
		/** A direct assignment before the supervisor was alerted that nobody took the cover (SCRUM-86). */
		NOT_ALERTED("not_alerted"),
		/** The member's facts changed since the check of a direct assignment: they are being checked again (SCRUM-86). */
		CHECK_OUTDATED("check_outdated"),
		/** The check is not back yet, or could not be made (SCRUM-86). */
		NOT_CHECKED("not_checked"),
		/** The rules refuse the member, and not only with rules that can be overridden (SCRUM-86). */
		NOT_ELIGIBLE("not_eligible");

		private final String code;

		Refusal(String code) {
			this.code = code;
		}

		String code() {
			return code;
		}
	}

	/** The accept is refused: 409 with the code, and the reason when the offer was withdrawn. */
	static class Refused extends RuntimeException {

		private final transient Refusal refusal;
		private final transient CoverOffer.Withdrawal reason;

		Refused(Refusal refusal, CoverOffer.Withdrawal reason) {
			super(refusal.code(), null, false, false);
			this.refusal = refusal;
			this.reason = reason;
		}

		Refusal refusal() {
			return refusal;
		}

		CoverOffer.Withdrawal reason() {
			return reason;
		}
	}

	/** No offer of this request for the member: never asked, or no such request (404, as for another's period). */
	static class NotAsked extends RuntimeException {

		NotAsked() {
			super("not asked", null, false, false);
		}
	}

	/** The cover cannot be taken until a current eligible evaluation exists (SCRUM-79). */
	static final class CheckBlocked extends RuntimeException {

		private final transient RefusalDetail detail;

		private CheckBlocked(String message, RefusalDetail detail) {
			super(message);
			this.detail = detail;
		}

		static CheckBlocked pending() {
			return new CheckBlocked(AssignmentBlock.CHECK_PENDING, RefusalDetail.CHECK_PENDING);
		}

		static CheckBlocked by(CoverOffer offer) {
			return new CheckBlocked(offer.refusal(), offer.refusalDetail());
		}

		RefusalDetail detail() {
			return detail;
		}
	}

	/** What an acceptance gives: the slot at once (200), or a wait for the supervisor (202, SCRUM-74). */
	sealed interface Outcome permits Accepted, Awaiting {
	}

	/** What the member now holds. */
	record Accepted(UUID coverRequestId, UUID slotId, UUID piqueteId, UUID assignmentId, SlotRole role,
			Instant startsAt, Instant endsAt, Instant filledAt) implements Outcome {
	}

	/** The member's acceptance is stored and waits for the supervisor (SCRUM-74 AC4). Nothing is assigned yet. */
	record Awaiting(UUID coverRequestId, UUID slotId, UUID piqueteId, SlotRole role, Instant startsAt, Instant endsAt,
			Instant acceptedAt, String status) implements Outcome {

		Awaiting(CoverRequest request) {
			this(request.getId(), request.getSlotId(), request.getPiqueteId(), request.getRole(), request.getStartsAt(),
					request.getEndsAt(), request.getAwaitingSince(), "AWAITING_APPROVAL");
		}
	}

	private static final Logger log = LoggerFactory.getLogger(CoverAcceptService.class);

	private final CoverRequestRepository requests;
	private final CoverOfferRepository offers;
	private final SlotRepository slots;
	private final AssignmentRepository assignments;
	private final CoverRequestService covers;
	private final Clock clock;
	private final Timer timeToFill;
	private final CorpsSettingsService settings;
	private final Notifications notifications;

	@SuppressWarnings("java:S107") // The requests, offers, slots, shifts, alerts, clock, metrics and corps settings
	CoverAcceptService(CoverRequestRepository requests, CoverOfferRepository offers, SlotRepository slots,
			AssignmentRepository assignments, CoverRequestService covers, Clock clock, MeterRegistry registry,
			CorpsSettingsService settings, Notifications notifications) {
		this.requests = requests;
		this.offers = offers;
		this.slots = slots;
		this.assignments = assignments;
		this.covers = covers;
		this.clock = clock;
		this.settings = settings;
		this.notifications = notifications;
		// SCRUM-73 AC3: the time from "I can't come" to the acceptance; the share under 15 min is the success
		// criterion (median < 15 min), read from the le="900.0" bucket over the count
		this.timeToFill = Timer.builder("escala.cover.time_to_fill")
				.description("From the slot opening (\"I can't come\") to a member accepting to cover it")
				.serviceLevelObjectives(Duration.ofMinutes(5), Duration.ofMinutes(15), Duration.ofMinutes(30),
						Duration.ofHours(1), Duration.ofHours(2))
				.register(registry);
	}

	// A refusal keeps the check it asked for
	@Transactional(noRollbackFor = CheckBlocked.class)
	Outcome accept(UUID coverRequestId, UUID memberId) {
		// Before anything is read: another cover this member accepts now, or a shift they are given, is waited for
		offers.holdRequests(coverRequestId, memberId);
		offers.holdOffersOf(memberId);
		CoverOffer offer = offers.findByCoverRequestIdAndMemberId(coverRequestId, memberId).orElseThrow(NotAsked::new);
		refuseIfPublished(offer);
		if (offer.isAccepted()) {
			// A second tap, or a retry: the slot is already theirs, or their acceptance already waits for the supervisor
			CoverRequest request = requests.findById(coverRequestId).orElseThrow(NotAsked::new);
			if (request.isAwaiting() && memberId.equals(request.getAwaitingMemberId())) {
				return new Awaiting(request);
			}
			return accepted(request);
		}
		if (offer.refusal() != null) {
			throw CheckBlocked.by(offer);
		}
		if (offer.getWithdrawnReason() != null) {
			throw new Refused(Refusal.NO_LONGER_ELIGIBLE, offer.getWithdrawnReason());
		}
		if (!offer.isOffered()) {
			throw new NotAsked();
		}
		CoverRequest request = requests.findById(coverRequestId).orElseThrow(NotAsked::new);
		Instant now = clock.instant();
		refuseUnlessOpen(request.getStatus(), request.getStartsAt(), now);
		if (covers.checkAgainIfShiftsChanged(request, offer)) {
			throw CheckBlocked.pending();
		}
		if (!holders(request).isEmpty()) {
			// Left open by a publication from before SCRUM-205: the slot has its member
			throw new Refused(Refusal.ALREADY_FILLED, null);
		}
		if (settings.approvalRequired()) {
			return awaitApproval(request, offer, memberId, now);
		}
		if (requests.fill(coverRequestId, memberId, now, CoverRequest.Status.OPEN, CoverRequest.Status.FILLED) == 0) {
			// Another member's answer was stored first, or the request closed meanwhile
			CoverRequest.Status status = requests.findById(coverRequestId).map(CoverRequest::getStatus)
					.orElse(CoverRequest.Status.CLOSED);
			log.info("cover accept not stored, the request changed first coverRequestId={} offerId={} status={}",
					coverRequestId, offer.getId(), status);
			throw new Refused(status == CoverRequest.Status.FILLED ? Refusal.ALREADY_FILLED : Refusal.CLOSED, null);
		}

		// The update cleared what was read: read the request and the offer again
		request = requests.findById(coverRequestId).orElseThrow();
		offer = offers.findById(offer.getId()).orElseThrow();
		offer.accept(now);
		slots.findById(request.getSlotId()).orElseThrow().covered();
		Assignment assignment = assignments.save(Assignment.ofCover(request, offer, now));
		covers.withdraw(memberId, request.getStartsAt(), request.getEndsAt(), CoverOffer.Withdrawal.ON_DUTY);
		covers.tellFilled(request);
		Duration toFill = Duration.between(request.getOpenedAt(), now);
		timeToFill.record(toFill);
		log.info("cover accepted coverRequestId={} offerId={} assignmentId={} timeToFillSeconds={}", request.getId(),
				offer.getId(), assignment.getId(), toFill.toSeconds());
		return new Accepted(request.getId(), request.getSlotId(), request.getPiqueteId(), assignment.getId(),
				request.getRole(), request.getStartsAt(), request.getEndsAt(), now);
	}

	/**
	 * SCRUM-74 AC4: the first acceptance stored waits for the supervisors who may approve. The member's offer is
	 * accepted, so the time to fill is measured from their tap, but no assignment is made until a supervisor approves.
	 */
	private Awaiting awaitApproval(CoverRequest request, CoverOffer offer, UUID memberId, Instant now) {
		UUID coverRequestId = request.getId();
		if (requests.await(coverRequestId, memberId, now, CoverRequest.Status.OPEN, CoverRequest.Status.AWAITING) == 0) {
			CoverRequest.Status status = requests.findById(coverRequestId).map(CoverRequest::getStatus)
					.orElse(CoverRequest.Status.CLOSED);
			log.info("cover accept not stored, the request changed first coverRequestId={} offerId={} status={}",
					coverRequestId, offer.getId(), status);
			refuseUnlessOpen(status, request.getStartsAt(), now);
			throw new Refused(Refusal.CLOSED, null);
		}
		CoverRequest waiting = requests.findById(coverRequestId).orElseThrow();
		offers.findById(offer.getId()).orElseThrow().accept(now);
		Duration toFill = Duration.between(waiting.getOpenedAt(), now);
		timeToFill.record(toFill);
		String week = CoverRequestService.week(waiting);
		settings.approvers(waiting.getVacatedMemberId(), memberId)
				.forEach(supervisor -> notifications.coverDecision(supervisor.getId(),
						NotificationType.COVER_APPROVAL_REQUESTED, week, waiting.getPiqueteId(), waiting.getStartsAt(),
						waiting.getEndsAt(), waiting.getId(), waiting.getRole().name(), null));
		log.info("cover accepted, waiting for the supervisor coverRequestId={} offerId={}", coverRequestId,
				offer.getId());
		return new Awaiting(waiting);
	}

	/**
	 * A publication filled the slot and closed the request (SCRUM-205): whoever was asked hears that the shift is covered,
	 * as when a colleague accepted first, whatever became of their own check. The member it put on the slot hears that they
	 * are on that shift. A request closed because its shift started is answered below.
	 */
	private void refuseIfPublished(CoverOffer offer) {
		if (offer.getOfferedAt() == null) {
			return;
		}
		requests.findById(offer.getCoverRequestId())
				.filter(request -> request.getStatus() == CoverRequest.Status.CLOSED)
				.ifPresent(request -> {
					List<Assignment> holders = holders(request);
					if (holders.stream().anyMatch(holder -> holder.getMemberId().equals(offer.getMemberId()))) {
						throw new Refused(Refusal.NO_LONGER_ELIGIBLE, CoverOffer.Withdrawal.ON_DUTY);
					}
					if (!holders.isEmpty() || clock.instant().isBefore(request.getStartsAt())) {
						throw new Refused(Refusal.ALREADY_FILLED, null);
					}
				});
	}

	/** Who is on the slot of the request: nobody, while it is still to be covered. */
	List<Assignment> holders(CoverRequest request) {
		return assignments.findBySlotIdAndStatus(request.getSlotId(), Assignment.Status.CONFIRMED);
	}

	static void refuseUnlessOpen(CoverRequest.Status status, Instant startsAt, Instant now) {
		if (status == CoverRequest.Status.FILLED) {
			throw new Refused(Refusal.ALREADY_FILLED, null);
		}
		if (status == CoverRequest.Status.AWAITING) {
			throw new Refused(Refusal.AWAITING_APPROVAL, null);
		}
		if (status == CoverRequest.Status.CLOSED || !now.isBefore(startsAt)) {
			throw new Refused(Refusal.CLOSED, null);
		}
	}

	// What the member already holds, for a second tap or a second approval
	Accepted accepted(CoverRequest request) {
		Assignment assignment = holders(request).stream()
				.filter(each -> request.getId().equals(each.getCoverRequestId()))
				.findFirst()
				.orElseThrow(NotAsked::new);
		return new Accepted(request.getId(), request.getSlotId(), request.getPiqueteId(), assignment.getId(),
				request.getRole(), request.getStartsAt(), request.getEndsAt(), request.getFilledAt());
	}
}
