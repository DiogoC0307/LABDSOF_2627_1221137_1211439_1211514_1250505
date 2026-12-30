package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.time.temporal.IsoFields;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.ServiceFunction;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

/**
 * Asking a colleague to swap two published shifts (SCRUM-68). The colleague must have the function of the shift they
 * would take, and the member who asks must have the function of the colleague's shift. The colleague is notified with
 * both shifts. A decline is kept so the member who asked can open the request and ask someone else. A shift that
 * starts in less than the corps notice points them to "I can't come".
 *
 * <p>When the colleague accepts (SCRUM-69), the two published assignments exchange holders. Each person must still have
 * the function of the shift they take, and both shifts must have a current eligible evaluation (SCRUM-79). While one is
 * pending, each member is checked by the eligibility worker (purpose SWAP) and the swap is applied when both are
 * eligible.
 *
 * <p>When the corps requires the supervisor's approval (SCRUM-74, RN11), a swap that would be applied waits instead:
 * the supervisors who may approve are asked, and nothing changes until one approves it, and only if its check is still
 * valid (RNF04): when an hour limit or a member's shifts changed since, both are checked again first (SCRUM-229). A
 * rejection keeps its reason, which both members see. With approval off, the swap is applied at once
 * and the supervisor is only informed (D-01).
 *
 * <p>A published week that changes or deletes one of the two shifts ends a swap still waiting (SCRUM-206).
 */
@Service
class SwapRequestService {

	private static final Logger log = LoggerFactory.getLogger(SwapRequestService.class);

	private static final String REQUESTER_SLOT = "requesterSlotId";
	private static final String COLLEAGUE_SLOT = "colleagueSlotId";
	private static final Refused COLLEAGUE_REFUSED = new Refused("Your colleague can't take this shift.",
			RefusalDetail.of("colleague_refused"));
	// The same whoever the rules refuse: the colleague's reason can be private (T-08)
	private static final String REFUSED_NOTE = "This swap can't be done: one of you can't take the other's shift.";

	// The longest reason a supervisor may give for a rejection (SCRUM-74)
	static final int MAX_REASON = 500;

	// What both members read when a published week ends their swap (SCRUM-206)
	private static final String SHIFT_CHANGED = "One of the two shifts changed, so the swap did not go ahead.";
	/** Why the rules refuse a swap, in words and as a code. */
	private record Refused(String message, RefusalDetail detail) {
	}

	private final SwapRequestRepository requests;
	private final AssignmentRepository assignments;
	private final MemberRepository members;
	private final Notifications notifications;
	private final SwapCheckRepository swapChecks;
	private final SwapChecks evaluations;
	private final Clock clock;
	private final SwapNotice notice;
	private final CorpsSettingsService settings;
	private final UnavailabilityPeriods unavailabilities;
	private final SlotRepository slots;

	@SuppressWarnings("java:S107") // The requests, shifts, members, checks, alerts, clock, notice, settings, periods, slots
	SwapRequestService(SwapRequestRepository requests, AssignmentRepository assignments, MemberRepository members,
			Notifications notifications, SwapCheckRepository swapChecks, SwapChecks evaluations, Clock clock,
			@Value("${escala.swap.minimum-notice:PT2H}") Duration minimumNotice, CorpsSettingsService settings,
			UnavailabilityPeriods unavailabilities, SlotRepository slots) {
		this.requests = requests;
		this.assignments = assignments;
		this.members = members;
		this.notifications = notifications;
		this.swapChecks = swapChecks;
		this.evaluations = evaluations;
		this.clock = clock;
		this.notice = new SwapNotice(minimumNotice);
		this.settings = settings;
		this.unavailabilities = unavailabilities;
		this.slots = slots;
	}

	/** The caller's own requests and the ones a colleague sent them, newest first. */
	@Transactional(readOnly = true)
	List<SwapResponse> involving(UUID memberId) {
		Map<UUID, Member> roster = roster();
		return requests.findInvolving(memberId).stream().map(request -> view(request, memberId, roster)).toList();
	}

	/**
	 * One request, for either member on it, or for someone who may approve once it waits for approval
	 * (SCRUM-74). Anyone else gets 404, so its existence is not revealed.
	 */
	@Transactional(readOnly = true)
	SwapResponse get(UUID memberId, UUID id) {
		SwapRequest request = requests.findById(id).orElseThrow(SwapRequestService::notFound);
		if (!memberId.equals(request.getRequesterId()) && !memberId.equals(request.getColleagueId())
				&& !(request.getApprovalRequestedAt() != null && settings.canApprove(members.findById(memberId).orElse(null)))) {
			throw notFound();
		}
		return view(request, memberId, roster());
	}

	/**
	 * Colleague shifts the caller may ask to swap with {@code slotId}: the colleague has the function of the caller's
	 * shift, and the caller has the function of the colleague's. A shift inside the notice answers 409.
	 */
	@Transactional(readOnly = true)
	List<SwapOption> options(UUID memberId, UUID slotId) {
		if (slotId == null) {
			throw new InvalidRequestException(List.of(new InvalidField("slotId", "required")));
		}
		Assignment mine = heldBy(slotId, memberId);
		tooSoon(mine);
		Member me = active(memberId);
		Map<UUID, Member> roster = roster();
		Instant now = clock.instant();
		return assignments.findByStatusAndEndsAtAfter(Assignment.Status.CONFIRMED, now).stream()
				.filter(other -> !other.getSlotId().equals(mine.getSlotId()))
				.filter(other -> !memberId.equals(other.getMemberId()))
				.filter(other -> other.getStartsAt().isAfter(now))
				.filter(other -> canSwap(me, mine, roster.get(other.getMemberId()), other))
				.sorted(Comparator.comparing(Assignment::getStartsAt))
				.map(other -> option(other, roster.get(other.getMemberId())))
				.toList();
	}

	/** Asks that colleague. They are notified with both shifts. The schedules do not change. */
	@Transactional
	SwapResponse ask(UUID memberId, SwapAsk ask) {
		if (ask == null || ask.requesterSlotId() == null || ask.colleagueSlotId() == null) {
			List<InvalidField> errors = new ArrayList<>();
			if (ask == null || ask.requesterSlotId() == null) {
				errors.add(new InvalidField(REQUESTER_SLOT, "required"));
			}
			if (ask == null || ask.colleagueSlotId() == null) {
				errors.add(new InvalidField(COLLEAGUE_SLOT, "required"));
			}
			throw new InvalidRequestException(errors);
		}
		if (ask.requesterSlotId().equals(ask.colleagueSlotId())) {
			throw new InvalidRequestException(List.of(new InvalidField(COLLEAGUE_SLOT, "invalid")));
		}
		Assignment mine = heldBy(ask.requesterSlotId(), memberId);
		tooSoon(mine);
		Assignment theirs = confirmed(ask.colleagueSlotId());
		if (memberId.equals(theirs.getMemberId())) {
			throw new SwapRefusals.SwapRefusal(COLLEAGUE_SLOT, "not_a_colleague", "Choose a colleague's shift.");
		}
		Member me = active(memberId);
		Member colleague = members.findByIdAndActiveTrue(theirs.getMemberId()).orElseThrow(SwapRequestService::notFound);
		if (!canSwap(me, mine, colleague, theirs)) {
			throw new SwapRefusals.SwapRefusal(COLLEAGUE_SLOT, "wrong_function",
					"This swap can't be asked: you both need the function of the shift you would take.");
		}
		if (requests.existsByRequesterAssignmentIdAndColleagueAssignmentIdAndStatus(mine.getId(), theirs.getId(),
				SwapRequest.Status.PENDING)) {
			throw new SwapRefusals.SwapRefusal(COLLEAGUE_SLOT, "already_asked",
					"You already asked this colleague to swap these shifts.");
		}
		SwapRequest request = requests.save(new SwapRequest(UUID.randomUUID(), mine, theirs, week(mine), clock.instant()));
		notifications.swapRequested(request.getColleagueId(), request.getWeek(), request.getRequesterPiqueteId(),
				request.getRequesterStartsAt(), request.getRequesterEndsAt(), request.getColleagueStartsAt(),
				request.getColleagueEndsAt(), request.getId(), request.getRequesterRole().name(),
				request.getColleagueRole().name());
		log.info("swap requested id={} requesterId={} colleagueId={}", request.getId(), memberId, colleague.getId());
		return view(request, memberId, Map.of(me.getId(), me, colleague.getId(), colleague));
	}

	/** The colleague declines. The member who asked can open the request and see that, then ask someone else. */
	@Transactional
	SwapResponse decline(UUID memberId, UUID id) {
		SwapRequest request = requests.findById(id).orElseThrow(SwapRequestService::notFound);
		if (!memberId.equals(request.getColleagueId())) {
			throw notFound();
		}
		if (!request.decline(clock.instant())) {
			throw SwapRefusals.SwapRefusal.closed("already_declined", "This request is already declined.");
		}
		notifications.swapDeclined(request.getRequesterId(), request.getWeek(), request.getRequesterPiqueteId(),
				request.getRequesterStartsAt(), request.getRequesterEndsAt(), request.getColleagueStartsAt(),
				request.getColleagueEndsAt(), request.getId(), request.getRequesterRole().name(),
				request.getColleagueRole().name());
		log.info("swap declined id={} colleagueId={}", request.getId(), memberId);
		return view(request, memberId, roster());
	}

	/**
	 * The colleague accepts. Each member is checked for the shift they would take, never for the one they leave
	 * (SCRUM-187): the acceptance is kept, a swap check is sent to the eligibility worker for each member, and
	 * {@link SwapRefusals.SwapAwaiting} answers 202; {@link #applyWhenEligible} applies it later. Accepting again uses
	 * the answers there are, if nothing changed since they were asked: a refused one answers 409, and one the
	 * worker failed to answer is asked again.
	 */
	@Transactional(noRollbackFor = SwapRefusals.SwapAwaiting.class)
	SwapResponse accept(UUID memberId, UUID id) {
		requests.lock(id);
		SwapRequest request = requests.findById(id).orElseThrow(SwapRequestService::notFound);
		if (!memberId.equals(request.getColleagueId())) {
			throw notFound();
		}
		if (!request.isPending()) {
			throw SwapRefusals.SwapRefusal.closed("already_closed", "This request is already closed.");
		}
		Assignment requesterShift = assignments.findById(request.getRequesterAssignmentId())
				.orElseThrow(SwapRequestService::notFound);
		Assignment colleagueShift = assignments.findById(request.getColleagueAssignmentId())
				.orElseThrow(SwapRequestService::notFound);
		if (requesterShift.getStatus() != Assignment.Status.CONFIRMED
				|| colleagueShift.getStatus() != Assignment.Status.CONFIRMED
				|| !request.getRequesterId().equals(requesterShift.getMemberId())
				|| !request.getColleagueId().equals(colleagueShift.getMemberId())) {
			throw SwapRefusals.SwapRefusal.shiftsChanged();
		}
		if (started(requesterShift, colleagueShift)) {
			throw SwapRefusals.SwapRefusal.closed("shift_started",
					"This swap can't be done: one of the shifts has already started.");
		}
		Member requester = active(request.getRequesterId());
		Member colleague = active(memberId);
		requireFunctions(requester, requesterShift, colleague, colleagueShift);
		return waitOrRefuse(request, requesterShift, colleagueShift);
	}

	/**
	 * A swap check was answered. When both are eligible, apply the exchange the colleague already agreed to. When one is
	 * refused, the member who asked is told once (SCRUM-219). Nothing happens while an answer is missing or failed, or
	 * once one of the shifts has started. A member who changed since they were checked is checked again.
	 */
	@Transactional
	void applyWhenEligible(UUID swapId) {
		SwapRequest request = requests.findById(swapId).orElse(null);
		if (request == null || request.getAcceptedAt() == null || !request.isPending()) {
			return;
		}
		Assignment requesterShift = assignments.findById(request.getRequesterAssignmentId()).orElse(null);
		Assignment colleagueShift = assignments.findById(request.getColleagueAssignmentId()).orElse(null);
		if (requesterShift == null || colleagueShift == null
				|| requesterShift.getStatus() != Assignment.Status.CONFIRMED
				|| colleagueShift.getStatus() != Assignment.Status.CONFIRMED
				|| !request.getRequesterId().equals(requesterShift.getMemberId())
				|| !request.getColleagueId().equals(colleagueShift.getMemberId())
				|| started(requesterShift, colleagueShift)) {
			return;
		}
		Member requester = members.findByIdAndActiveTrue(request.getRequesterId()).orElse(null);
		Member colleague = members.findByIdAndActiveTrue(request.getColleagueId()).orElse(null);
		if (requester == null || !canSwap(requester, requesterShift, colleague, colleagueShift)) {
			return;
		}
		evaluations.request(request, requesterShift, colleagueShift);
		if (bothEligible(request)) {
			applyOrAwait(request, requesterShift, colleagueShift);
		}
		else if (swapChecks.findBySwapRequestId(swapId).stream().anyMatch(SwapCheck::isRefused)) {
			tellRefused(request);
		}
	}

	// The request stays pending: the colleague may accept again if they become free. The worker answers for each member,
	// and again each time, so the member who asked is told only the first time.
	private void tellRefused(SwapRequest request) {
		if (!notifications.swapRefusalTold(request.getRequesterId(), request.getId())) {
			tell(request.getRequesterId(), NotificationType.SWAP_DECLINED, request, REFUSED_NOTE);
			log.info("swap refused by the rules id={}", request.getId());
		}
	}

	/** Holds the swap before one of its checks changes, in the order an accept takes them. */
	void hold(UUID swapId) {
		requests.lock(swapId);
	}

	Member member(UUID memberId) {
		return active(memberId);
	}

	/**
	 * The supervisor approves a swap waiting for them (SCRUM-74): it is applied only if both shifts are still held by
	 * the same members, each still has the function of the shift they take, and the eligibility check is still valid
	 * (RNF04). A check asked with other facts, such as the hour limits of before, is asked again and the swap keeps
	 * waiting: {@link SwapRefusals.CheckPending} answers 409, and approving again uses the new answers (SCRUM-229).
	 * Approving again a swap already approved answers the same swap (RNF05).
	 */
	@Transactional(noRollbackFor = SwapRefusals.CheckPending.class)
	SwapResponse approve(UUID supervisorId, UUID id) {
		requests.lock(id);
		SwapRequest request = requests.findById(id).orElseThrow(SwapRequestService::notFound);
		Member supervisor = approver(supervisorId, request);
		if (request.getStatus() == SwapRequest.Status.ACCEPTED && supervisorId.equals(request.getDecidedBy())) {
			return view(request, supervisorId, roster());
		}
		if (!request.isAwaitingApproval()) {
			throw SwapRefusals.SwapRefusal.notWaiting();
		}
		Assignment requesterShift = assignments.findById(request.getRequesterAssignmentId())
				.orElseThrow(SwapRequestService::notFound);
		Assignment colleagueShift = assignments.findById(request.getColleagueAssignmentId())
				.orElseThrow(SwapRequestService::notFound);
		if (requesterShift.getStatus() != Assignment.Status.CONFIRMED
				|| colleagueShift.getStatus() != Assignment.Status.CONFIRMED
				|| !request.getRequesterId().equals(requesterShift.getMemberId())
				|| !request.getColleagueId().equals(colleagueShift.getMemberId())) {
			throw SwapRefusals.SwapRefusal.shiftsChanged();
		}
		if (started(requesterShift, colleagueShift)) {
			throw SwapRefusals.SwapRefusal.closed("shift_started_before_approval",
					"This swap can't be approved: one of the shifts has already started.");
		}
		requireFunctions(active(request.getRequesterId()), requesterShift, active(request.getColleagueId()),
				colleagueShift);
		requireCurrentChecks(request, requesterShift, colleagueShift);
		request.approvedBy(supervisor.getId(), clock.instant());
		exchange(request, requesterShift, colleagueShift);
		log.info("swap approved id={} supervisorId={}", request.getId(), supervisorId);
		return view(request, supervisorId, roster());
	}

	/**
	 * The supervisor rejects a swap waiting for them, with a reason (SCRUM-74 AC2). Nothing changes; both members are
	 * told and see the reason when they open the request. Rejecting again answers the same swap (RNF05).
	 */
	@Transactional
	SwapResponse reject(UUID supervisorId, UUID id, String reason) {
		String text = reason == null ? "" : reason.strip();
		if (text.isEmpty()) {
			throw new InvalidRequestException(List.of(new InvalidField("reason", "required")));
		}
		if (text.length() > MAX_REASON) {
			throw new InvalidRequestException(List.of(new InvalidField("reason", "too_long")));
		}
		SwapRequest request = requests.findById(id).orElseThrow(SwapRequestService::notFound);
		approver(supervisorId, request);
		if (request.getStatus() == SwapRequest.Status.REJECTED && supervisorId.equals(request.getDecidedBy())) {
			return view(request, supervisorId, roster());
		}
		if (!request.reject(supervisorId, text, clock.instant())) {
			throw SwapRefusals.SwapRefusal.notWaiting();
		}
		tellMembersRejected(request);
		log.info("swap rejected id={} supervisorId={}", request.getId(), supervisorId);
		return view(request, supervisorId, roster());
	}

	/**
	 * A published week changed or deleted the shifts of these assignments, so a swap still waiting on one of them ends:
	 * both members are told why, and so are the supervisors who were asked to approve it (SCRUM-206). The publication
	 * already holds these swaps, so an acceptance or an approval at the same moment comes before it or finds them closed.
	 */
	@EventListener
	@Transactional
	public void shiftsChanged(Assignment.Cancelled cancelled) {
		List<UUID> changed = cancelled.assignments().stream().map(Assignment::getId).toList();
		for (SwapRequest request : requests.findWaitingOn(changed)) {
			boolean askedSupervisors = request.isAwaitingApproval();
			request.end(SHIFT_CHANGED, clock.instant());
			tellMembersRejected(request);
			if (askedSupervisors) {
				settings.approvers(request.getRequesterId(), request.getColleagueId()).forEach(supervisor -> tell(
						supervisor.getId(), NotificationType.SWAP_REJECTED, request, request.getRejectionReason()));
			}
			log.info("swap ended id={} because one of its shifts changed", request.getId());
		}
	}

	private void tellMembersRejected(SwapRequest request) {
		for (UUID member : List.of(request.getRequesterId(), request.getColleagueId())) {
			tell(member, NotificationType.SWAP_REJECTED, request, request.getRejectionReason());
		}
	}

	/**
	 * Applies the swap, or, when the corps requires approval (SCRUM-74 AC1), keeps it waiting and asks the supervisors
	 * who may approve. Nothing changes until one of them approves.
	 */
	private void applyOrAwait(SwapRequest request, Assignment requesterShift, Assignment colleagueShift) {
		if (!settings.approvalRequired()) {
			exchange(request, requesterShift, colleagueShift);
			return;
		}
		if (request.awaitApproval(clock.instant())) {
			settings.approvers(request.getRequesterId(), request.getColleagueId())
					.forEach(supervisor -> tell(supervisor.getId(), NotificationType.SWAP_APPROVAL_REQUESTED, request,
							null));
		}
	}

	// RNF04: both swap checks, one of each member for the shift they take, are eligible and newer than the request, and
	// neither member declared an unavailability over that shift since. The evaluations the shifts already have are of
	// the members who leave them, so they don't count here. A check asked with other facts is asked again, as when the
	// colleague accepts, and so is one the worker failed to answer (SCRUM-229).
	private void requireCurrentChecks(SwapRequest request, Assignment requesterShift, Assignment colleagueShift) {
		if (unavailable(request.getRequesterId(), colleagueShift) || unavailable(request.getColleagueId(), requesterShift)) {
			throw checkNoLongerValid();
		}
		evaluations.request(request, requesterShift, colleagueShift);
		List<SwapCheck> checks = swapChecks.findBySwapRequestId(request.getId());
		if (checks.stream().anyMatch(SwapCheck::isRefused)) {
			throw new SwapRefusals.SwapRefusal("id", "not_eligible", "This swap can't be approved. " + refusals(checks),
					RefusalDetail.members(refusedMembers(checks)));
		}
		evaluations.retryFailed(request, requesterShift, colleagueShift);
		if (checks.stream().anyMatch(SwapCheck::isPending)) {
			throw new SwapRefusals.CheckPending();
		}
		if (!bothEligible(request)) {
			throw checkNoLongerValid();
		}
	}

	private boolean unavailable(UUID memberId, Assignment taking) {
		return !unavailabilities.overlapping(memberId, taking.getStartsAt(), taking.getEndsAt()).isEmpty();
	}

	private static SwapRefusals.SwapRefusal checkNoLongerValid() {
		return new SwapRefusals.SwapRefusal("id", "not_eligible",
				"This swap can't be approved: its eligibility check is no longer valid.",
				RefusalDetail.of("check_no_longer_valid"));
	}

	// Who can't take the other's shift, and why. For the supervisor, who reads the reason of a cover too; a member
	// reads only their own (T-08)
	private String refusals(List<SwapCheck> checks) {
		Map<UUID, Member> roster = roster();
		return checks.stream().filter(SwapCheck::isRefused)
				.map(check -> name(roster, check.getMemberId()) + ": " + check.refusal())
				.collect(Collectors.joining(" "));
	}

	private List<RefusalDetail.MemberRefusal> refusedMembers(List<SwapCheck> checks) {
		Map<UUID, Member> roster = roster();
		return checks.stream().filter(SwapCheck::isRefused)
				.map(check -> new RefusalDetail.MemberRefusal(name(roster, check.getMemberId()), check.rules())).toList();
	}

	// Someone who may approve (RN11), and not one of the two members. 403 otherwise.
	private Member approver(UUID supervisorId, SwapRequest request) {
		Member supervisor = members.findById(supervisorId).orElse(null);
		if (!settings.canApprove(supervisor) || supervisorId.equals(request.getRequesterId())
				|| supervisorId.equals(request.getColleagueId())) {
			throw new ResponseStatusException(HttpStatus.FORBIDDEN);
		}
		return supervisor;
	}

	private void tell(UUID memberId, NotificationType type, SwapRequest request, String note) {
		notifications.swapDecision(memberId, type, request.getWeek(), request.getRequesterPiqueteId(),
				request.getRequesterStartsAt(), request.getRequesterEndsAt(), request.getColleagueStartsAt(),
				request.getColleagueEndsAt(), request.getId(), request.getRequesterRole().name(),
				request.getColleagueRole().name(), note);
	}

	private SwapResponse waitOrRefuse(SwapRequest request, Assignment requesterShift, Assignment colleagueShift) {
		evaluations.request(request, requesterShift, colleagueShift);
		Refused refused = refusal(swapChecks.findBySwapRequestId(request.getId()), request.getColleagueId());
		if (refused != null) {
			throw new SwapRefusals.SwapRefusal("id", "not_eligible", refused.message(), refused.detail());
		}
		// Only when someone accepts or approves: a worker that keeps failing would otherwise be asked without end
		evaluations.retryFailed(request, requesterShift, colleagueShift);
		if (bothEligible(request)) {
			applyOrAwait(request, requesterShift, colleagueShift);
			return view(request, request.getColleagueId(), roster());
		}
		request.markColleagueAccepted(clock.instant());
		throw new SwapRefusals.SwapAwaiting(view(request, request.getColleagueId(), roster()));
	}

	private boolean bothEligible(SwapRequest request) {
		List<SwapCheck> both = swapChecks.findBySwapRequestId(request.getId());
		return both.size() == 2 && both.stream().allMatch(check -> check.isFreshEligible(request.getCreatedAt()));
	}

	// Why one of the two can't take the other's shift, or null. A member reads the reason of their own check only: the
	// colleague's says when they are away or which certification they lack (T-08).
	private static Refused refusal(List<SwapCheck> checks, UUID reader) {
		List<SwapCheck> refused = checks.stream().filter(SwapCheck::isRefused).toList();
		if (refused.isEmpty()) {
			return null;
		}
		return refused.stream().filter(check -> reader.equals(check.getMemberId()))
				.map(check -> new Refused(check.refusal(), RefusalDetail.rules(check.rules()))).findFirst()
				.orElse(COLLEAGUE_REFUSED);
	}

	private void exchange(SwapRequest request, Assignment requesterShift, Assignment colleagueShift) {
		requesterShift.giveTo(request.getColleagueId());
		colleagueShift.giveTo(request.getRequesterId());
		moveConfirmations(requesterShift, colleagueShift);
		Instant now = clock.instant();
		requesterShift.noteChange(now);
		colleagueShift.noteChange(now);
		request.accept(now);
		tellApplied(request);
		log.info("swap applied id={} requesterId={} colleagueId={}", request.getId(), request.getRequesterId(),
				request.getColleagueId());
	}

	/**
	 * Nobody has asked the two members about the shift they take, whatever the one before them answered (SCRUM-222). Two
	 * who swap their roles on one shift were already asked about it: each keeps their own answer.
	 */
	private void moveConfirmations(Assignment requesterShift, Assignment colleagueShift) {
		Slot requesterSlot = slots.findById(requesterShift.getSlotId()).orElseThrow();
		Slot colleagueSlot = slots.findById(colleagueShift.getSlotId()).orElseThrow();
		boolean sameShift = requesterShift.getPiqueteId().equals(colleagueShift.getPiqueteId());
		Slot.Confirmation ofRequester = requesterSlot.getConfirmation();
		requesterSlot.setConfirmation(sameShift ? colleagueSlot.getConfirmation() : Slot.Confirmation.NOT_ASKED);
		colleagueSlot.setConfirmation(sameShift ? ofRequester : Slot.Confirmation.NOT_ASKED);
	}

	private void requireFunctions(Member requester, Assignment requesterShift, Member colleague,
			Assignment colleagueShift) {
		if (canSwap(requester, requesterShift, colleague, colleagueShift)) {
			return;
		}
		// canSwap is false when the colleague is missing. Do not read them then: that is the same refusal.
		if (colleague != null && requesterShift.getRole() == SlotRole.DRIVER
				&& !colleague.getFunctions().contains(ServiceFunction.DRIVER)) {
			DayOfWeek day = requesterShift.getStartsAt().atZone(PiqueteService.LISBON).getDayOfWeek();
			throw new SwapRefusals.SwapRefusal("id", "no_driver",
					"This swap can't be done: the " + day.getDisplayName(TextStyle.FULL, Locale.ENGLISH)
							+ " piquete would have no driver.",
					RefusalDetail.noDriver(day));
		}
		throw new SwapRefusals.SwapRefusal("id", "wrong_function",
				"This swap can't be asked: you both need the function of the shift you would take.");
	}

	private void tellApplied(SwapRequest request) {
		notifications.swapApplied(request.getRequesterId(), request.getWeek(), request.getRequesterPiqueteId(),
				request.getRequesterStartsAt(), request.getRequesterEndsAt(), request.getColleagueStartsAt(),
				request.getColleagueEndsAt(), request.getId(), request.getRequesterRole().name(),
				request.getColleagueRole().name());
		notifications.swapApplied(request.getColleagueId(), request.getWeek(), request.getRequesterPiqueteId(),
				request.getRequesterStartsAt(), request.getRequesterEndsAt(), request.getColleagueStartsAt(),
				request.getColleagueEndsAt(), request.getId(), request.getRequesterRole().name(),
				request.getColleagueRole().name());
		members.findByActiveTrue().stream()
				.filter(member -> member.getAccessRole() == AccessRole.SUPERVISOR)
				.filter(member -> !member.getId().equals(request.getRequesterId())
						&& !member.getId().equals(request.getColleagueId()))
				.forEach(supervisor -> notifications.swapApplied(supervisor.getId(), request.getWeek(),
						request.getRequesterPiqueteId(), request.getRequesterStartsAt(), request.getRequesterEndsAt(),
						request.getColleagueStartsAt(), request.getColleagueEndsAt(), request.getId(),
						request.getRequesterRole().name(), request.getColleagueRole().name()));
	}

	private Assignment heldBy(UUID slotId, UUID memberId) {
		Assignment assignment = confirmed(slotId);
		if (!memberId.equals(assignment.getMemberId())) {
			throw notFound();
		}
		return assignment;
	}

	private Assignment confirmed(UUID slotId) {
		return assignments.findBySlotIdAndStatus(slotId, Assignment.Status.CONFIRMED).stream()
				.max(Comparator.comparing(Assignment::getStartsAt))
				.orElseThrow(SwapRequestService::notFound);
	}

	// From the minute it starts, a shift is served by who holds it: it is no longer swapped
	private boolean started(Assignment requesterShift, Assignment colleagueShift) {
		Instant now = clock.instant();
		return !now.isBefore(requesterShift.getStartsAt()) || !now.isBefore(colleagueShift.getStartsAt());
	}

	private void tooSoon(Assignment mine) {
		if (notice.tooSoon(mine.getStartsAt(), clock.instant())) {
			throw new SwapRefusals.SwapRefusal(REQUESTER_SLOT, "too_soon", notice.tooSoonMessage(),
					notice.tooSoonDetail());
		}
	}

	private Member active(UUID memberId) {
		return members.findByIdAndActiveTrue(memberId).orElseThrow(SwapRequestService::notFound);
	}

	/**
	 * The colleague takes the caller's shift, so they need its function. The caller takes the colleague's shift, so
	 * they need that function. This is the function each member holds (SCRUM-77), not the eligibility worker.
	 */
	private static boolean canSwap(Member requester, Assignment requesterShift, Member colleague,
			Assignment colleagueShift) {
		if (colleague == null) {
			return false;
		}
		return colleague.getFunctions().contains(function(requesterShift))
				&& requester.getFunctions().contains(function(colleagueShift));
	}

	private static ServiceFunction function(Assignment assignment) {
		return ServiceFunction.valueOf(assignment.getRole().name());
	}

	private Map<UUID, Member> roster() {
		return members.findByActiveTrue().stream().collect(Collectors.toMap(Member::getId, Function.identity()));
	}

	private SwapResponse view(SwapRequest request, UUID reader, Map<UUID, Member> roster) {
		List<SwapCheck> checks = request.isPending() && request.getAcceptedAt() != null
				? swapChecks.findBySwapRequestId(request.getId())
				: List.of();
		Refused refused = refusal(checks, reader);
		return new SwapResponse(request.getId(), request.getStatus(), request.getRequesterId(), request.getColleagueId(),
				name(roster, request.getRequesterId()), name(roster, request.getColleagueId()),
				request.getRequesterRole(), request.getRequesterStartsAt(), request.getRequesterEndsAt(),
				request.getColleagueRole(), request.getColleagueStartsAt(), request.getColleagueEndsAt(),
				request.getRequesterSlotId(), request.getColleagueSlotId(), request.getWeek(),
				refused == null ? null : refused.message(), refused == null ? null : refused.detail(),
				refused == null && checks.stream().anyMatch(SwapCheck::isFailed), request.getRejectionReason(),
				request.isEndedByShiftChange() ? Boolean.TRUE : null);
	}

	private static SwapOption option(Assignment assignment, Member member) {
		return new SwapOption(assignment.getSlotId(), assignment.getMemberId(),
				member == null ? "Unknown member" : member.getFullName(), assignment.getRole(), assignment.getStartsAt(),
				assignment.getEndsAt());
	}

	private static String name(Map<UUID, Member> roster, UUID memberId) {
		Member member = roster.get(memberId);
		return member == null ? "Unknown member" : member.getFullName();
	}

	private static String week(Assignment assignment) {
		LocalDate day = assignment.getStartsAt().atZone(PiqueteService.LISBON).toLocalDate();
		return "%d-W%02d".formatted(day.get(IsoFields.WEEK_BASED_YEAR), day.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
	}

	private static ResponseStatusException notFound() {
		return new ResponseStatusException(HttpStatus.NOT_FOUND);
	}
}
