package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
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
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.ServiceFunction;
import pt.isep.escala.escalaapi.notification.Notifications;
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
 */
@Service
class SwapRequestService {

	private static final Logger log = LoggerFactory.getLogger(SwapRequestService.class);

	private static final String REQUESTER_SLOT = "requesterSlotId";
	private static final String COLLEAGUE_SLOT = "colleagueSlotId";

	private final SwapRequestRepository requests;
	private final AssignmentRepository assignments;
	private final MemberRepository members;
	private final Notifications notifications;
	private final SwapCheckRepository swapChecks;
	private final SwapChecks evaluations;
	private final Clock clock;
	private final SwapNotice notice;

	SwapRequestService(SwapRequestRepository requests, AssignmentRepository assignments, MemberRepository members,
			Notifications notifications, SwapCheckRepository swapChecks, SwapChecks evaluations, Clock clock,
			@Value("${escala.swap.minimum-notice:PT2H}") Duration minimumNotice) {
		this.requests = requests;
		this.assignments = assignments;
		this.members = members;
		this.notifications = notifications;
		this.swapChecks = swapChecks;
		this.evaluations = evaluations;
		this.clock = clock;
		this.notice = new SwapNotice(minimumNotice);
	}

	/** The caller's own requests and the ones a colleague sent them, newest first. */
	@Transactional(readOnly = true)
	List<SwapResponse> involving(UUID memberId) {
		Map<UUID, Member> roster = roster();
		return requests.findInvolving(memberId).stream().map(request -> view(request, roster)).toList();
	}

	/** One request, for either member on it. Anyone else gets 404, so its existence is not revealed. */
	@Transactional(readOnly = true)
	SwapResponse get(UUID memberId, UUID id) {
		SwapRequest request = requests.findById(id).orElseThrow(SwapRequestService::notFound);
		if (!memberId.equals(request.getRequesterId()) && !memberId.equals(request.getColleagueId())) {
			throw notFound();
		}
		return view(request, roster());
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
		return view(request, Map.of(me.getId(), me, colleague.getId(), colleague));
	}

	/** The colleague declines. The member who asked can open the request and see that, then ask someone else. */
	@Transactional
	SwapResponse decline(UUID memberId, UUID id) {
		SwapRequest request = requests.findById(id).orElseThrow(SwapRequestService::notFound);
		if (!memberId.equals(request.getColleagueId())) {
			throw notFound();
		}
		if (!request.decline(clock.instant())) {
			throw new SwapRefusals.SwapRefusal("id", "already_closed", "This request is already declined.");
		}
		notifications.swapDeclined(request.getRequesterId(), request.getWeek(), request.getRequesterPiqueteId(),
				request.getRequesterStartsAt(), request.getRequesterEndsAt(), request.getColleagueStartsAt(),
				request.getColleagueEndsAt(), request.getId(), request.getRequesterRole().name(),
				request.getColleagueRole().name());
		log.info("swap declined id={} colleagueId={}", request.getId(), memberId);
		return view(request, roster());
	}

	/**
	 * The colleague accepts. When both shifts have a current eligible evaluation, they exchange holders, both members
	 * are told, and so is every supervisor. An ineligible or outdated evaluation refuses the swap. While a check is
	 * pending, the acceptance is kept, a swap check is sent to the eligibility worker for each member, and
	 * {@link SwapRefusals.SwapAwaiting} answers 202; {@link #applyWhenEligible} applies it later.
	 */
	@Transactional(noRollbackFor = SwapRefusals.SwapAwaiting.class)
	SwapResponse accept(UUID memberId, UUID id) {
		SwapRequest request = requests.findById(id).orElseThrow(SwapRequestService::notFound);
		if (!memberId.equals(request.getColleagueId())) {
			throw notFound();
		}
		if (!request.isPending()) {
			throw new SwapRefusals.SwapRefusal("id", "already_closed", "This request is already closed.");
		}
		Assignment requesterShift = assignments.findById(request.getRequesterAssignmentId())
				.orElseThrow(SwapRequestService::notFound);
		Assignment colleagueShift = assignments.findById(request.getColleagueAssignmentId())
				.orElseThrow(SwapRequestService::notFound);
		if (requesterShift.getStatus() != Assignment.Status.CONFIRMED
				|| colleagueShift.getStatus() != Assignment.Status.CONFIRMED
				|| !request.getRequesterId().equals(requesterShift.getMemberId())
				|| !request.getColleagueId().equals(colleagueShift.getMemberId())) {
			throw new SwapRefusals.SwapRefusal("id", "already_closed", "This swap can't be done: the shifts have changed.");
		}
		Member requester = active(request.getRequesterId());
		Member colleague = active(memberId);
		requireFunctions(requester, requesterShift, colleague, colleagueShift);
		String blocked = blocked(requesterShift, colleagueShift);
		if (blocked != null) {
			return waitOrRefuse(request, requesterShift, colleagueShift, blocked);
		}
		exchange(request, requesterShift, colleagueShift);
		log.info("swap applied id={} requesterId={} colleagueId={}", request.getId(), requester.getId(), memberId);
		return view(request, roster());
	}

	/**
	 * Both swap checks are now eligible. Apply the exchange the colleague already agreed to. Nothing happens when the
	 * answer is still missing, refused, or older than the request.
	 */
	@Transactional
	void applyWhenEligible(UUID swapId) {
		SwapRequest request = requests.findById(swapId).orElse(null);
		if (request == null || request.getAcceptedAt() == null || !request.isPending()) {
			return;
		}
		List<SwapCheck> both = swapChecks.findBySwapRequestId(swapId);
		if (both.size() != 2 || both.stream().anyMatch(check -> !check.isFreshEligible(request.getCreatedAt()))) {
			return;
		}
		Assignment requesterShift = assignments.findById(request.getRequesterAssignmentId()).orElse(null);
		Assignment colleagueShift = assignments.findById(request.getColleagueAssignmentId()).orElse(null);
		if (requesterShift == null || colleagueShift == null
				|| requesterShift.getStatus() != Assignment.Status.CONFIRMED
				|| colleagueShift.getStatus() != Assignment.Status.CONFIRMED
				|| !request.getRequesterId().equals(requesterShift.getMemberId())
				|| !request.getColleagueId().equals(colleagueShift.getMemberId())) {
			return;
		}
		exchange(request, requesterShift, colleagueShift);
		log.info("swap applied after evaluation id={}", request.getId());
	}

	Member member(UUID memberId) {
		return active(memberId);
	}

	private SwapResponse waitOrRefuse(SwapRequest request, Assignment requesterShift, Assignment colleagueShift,
			String blocked) {
		if (!AssignmentBlock.CHECK_PENDING.equals(blocked)) {
			String code = AssignmentBlock.OUTDATED.equals(blocked) ? "outdated" : "not_eligible";
			throw new SwapRefusals.SwapRefusal("id", code, blocked);
		}
		List<SwapCheck> existing = swapChecks.findBySwapRequestId(request.getId());
		if (existing.stream().anyMatch(SwapCheck::isRefused)) {
			String message = existing.stream().filter(SwapCheck::isRefused).map(SwapCheck::refusal).findFirst()
					.orElse(AssignmentBlock.CHECK_PENDING);
			throw new SwapRefusals.SwapRefusal("id", "not_eligible", message);
		}
		if (existing.size() == 2 && existing.stream().allMatch(check -> check.isFreshEligible(request.getCreatedAt()))) {
			exchange(request, requesterShift, colleagueShift);
			return view(request, roster());
		}
		request.markColleagueAccepted(clock.instant());
		evaluations.request(request, requesterShift, colleagueShift);
		throw new SwapRefusals.SwapAwaiting(view(request, roster()));
	}

	private static String blocked(Assignment requesterShift, Assignment colleagueShift) {
		String requester = AssignmentBlock.refusal(requesterShift);
		String colleague = AssignmentBlock.refusal(colleagueShift);
		if (requester == null && colleague == null) {
			return null;
		}
		if (requester != null && !AssignmentBlock.CHECK_PENDING.equals(requester)) {
			return requester;
		}
		if (colleague != null && !AssignmentBlock.CHECK_PENDING.equals(colleague)) {
			return colleague;
		}
		return AssignmentBlock.CHECK_PENDING;
	}

	private void exchange(SwapRequest request, Assignment requesterShift, Assignment colleagueShift) {
		requesterShift.giveTo(request.getColleagueId());
		colleagueShift.giveTo(request.getRequesterId());
		Instant now = clock.instant();
		requesterShift.noteChange(now);
		colleagueShift.noteChange(now);
		request.accept(now);
		tellApplied(request);
	}

	private void requireFunctions(Member requester, Assignment requesterShift, Member colleague,
			Assignment colleagueShift) {
		if (canSwap(requester, requesterShift, colleague, colleagueShift)) {
			return;
		}
		// canSwap is false when the colleague is missing. Do not read them then: that is the same refusal.
		if (colleague != null && requesterShift.getRole() == SlotRole.DRIVER
				&& !colleague.getFunctions().contains(ServiceFunction.DRIVER)) {
			String day = requesterShift.getStartsAt().atZone(PiqueteService.LISBON).getDayOfWeek()
					.getDisplayName(TextStyle.FULL, Locale.ENGLISH);
			throw new SwapRefusals.SwapRefusal("id", "no_driver",
					"This swap can't be done: the " + day + " piquete would have no driver.");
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

	private void tooSoon(Assignment mine) {
		if (notice.tooSoon(mine.getStartsAt(), clock.instant())) {
			throw new SwapRefusals.SwapRefusal(REQUESTER_SLOT, "too_soon", notice.tooSoonMessage());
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

	private SwapResponse view(SwapRequest request, Map<UUID, Member> roster) {
		return new SwapResponse(request.getId(), request.getStatus(), request.getRequesterId(), request.getColleagueId(),
				name(roster, request.getRequesterId()), name(roster, request.getColleagueId()),
				request.getRequesterRole(), request.getRequesterStartsAt(), request.getRequesterEndsAt(),
				request.getColleagueRole(), request.getColleagueStartsAt(), request.getColleagueEndsAt(),
				request.getRequesterSlotId(), request.getColleagueSlotId(), request.getWeek());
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
