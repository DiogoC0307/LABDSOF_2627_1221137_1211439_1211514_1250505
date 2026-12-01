package pt.isep.escala.escalaapi.piquete;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Accepting a cover request in one tap (SCRUM-73, ADR 0021). The answer is given at once (200): the member was already
 * checked by the eligibility rules when they were asked, and an offer whose facts changed since then was withdrawn
 * (CoverRequestService.withdraw), so no rule runs here. Of two members accepting at once, only the first stored answer
 * fills the request; the other gets 409 already_filled and is told the slot is covered.
 */
@Service
class CoverAcceptService {

	/** Why an accept is refused (409); the PWA shows the reason (UC03 step 3b). */
	enum Refusal {
		ALREADY_FILLED("already_filled"),
		CLOSED("closed"),
		NO_LONGER_ELIGIBLE("no_longer_eligible");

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

		CheckBlocked(String message) {
			super(message);
		}
	}

	/** What the member now holds. */
	record Accepted(UUID coverRequestId, UUID slotId, UUID piqueteId, UUID assignmentId, SlotRole role,
			Instant startsAt, Instant endsAt, Instant filledAt) {
	}

	private static final Logger log = LoggerFactory.getLogger(CoverAcceptService.class);

	private final CoverRequestRepository requests;
	private final CoverOfferRepository offers;
	private final SlotRepository slots;
	private final AssignmentRepository assignments;
	private final CoverRequestService covers;
	private final Clock clock;
	private final Timer timeToFill;

	CoverAcceptService(CoverRequestRepository requests, CoverOfferRepository offers, SlotRepository slots,
			AssignmentRepository assignments, CoverRequestService covers, Clock clock, MeterRegistry registry) {
		this.requests = requests;
		this.offers = offers;
		this.slots = slots;
		this.assignments = assignments;
		this.covers = covers;
		this.clock = clock;
		// SCRUM-73 AC3: the time from "I can't come" to the acceptance; the share under 15 min is the success
		// criterion (median < 15 min), read from the le="900.0" bucket over the count
		this.timeToFill = Timer.builder("escala.cover.time_to_fill")
				.description("From the slot opening (\"I can't come\") to a member accepting to cover it")
				.serviceLevelObjectives(Duration.ofMinutes(5), Duration.ofMinutes(15), Duration.ofMinutes(30),
						Duration.ofHours(1), Duration.ofHours(2))
				.register(registry);
	}

	@Transactional
	Accepted accept(UUID coverRequestId, UUID memberId) {
		CoverOffer offer = offers.findByCoverRequestIdAndMemberId(coverRequestId, memberId).orElseThrow(NotAsked::new);
		if (offer.isAccepted()) {
			// A second tap, or a retry: the slot is already theirs
			return accepted(requests.findById(coverRequestId).orElseThrow(NotAsked::new));
		}
		if (offer.getEvaluationState() == CoverOffer.EvaluationState.PENDING) {
			throw new CheckBlocked(AssignmentBlock.CHECK_PENDING);
		}
		if (offer.getEvaluationState() == CoverOffer.EvaluationState.FAILED
				|| CoverOffer.INELIGIBLE.equals(offer.getResult())) {
			throw new CheckBlocked(RuleReasons.text(offer.getViolatedRules()));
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

	private static void refuseUnlessOpen(CoverRequest.Status status, Instant startsAt, Instant now) {
		if (status == CoverRequest.Status.FILLED) {
			throw new Refused(Refusal.ALREADY_FILLED, null);
		}
		if (status == CoverRequest.Status.CLOSED || !now.isBefore(startsAt)) {
			throw new Refused(Refusal.CLOSED, null);
		}
	}

	// What the member already holds, for a second tap
	private Accepted accepted(CoverRequest request) {
		Assignment assignment = assignments.findBySlotIdAndStatus(request.getSlotId(), Assignment.Status.CONFIRMED)
				.stream()
				.filter(each -> request.getId().equals(each.getCoverRequestId()))
				.findFirst()
				.orElseThrow(NotAsked::new);
		return new Accepted(request.getId(), request.getSlotId(), request.getPiqueteId(), assignment.getId(),
				request.getRole(), request.getStartsAt(), request.getEndsAt(), request.getFilledAt());
	}
}
