package pt.isep.escala.escalaapi.piquete;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.IsoFields;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.AccessRole;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.member.ServiceFunction;
import pt.isep.escala.escalaapi.metrics.EvaluationMetrics;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.outbox.OutboxEvent;
import pt.isep.escala.escalaapi.outbox.OutboxEventRepository;
import pt.isep.escala.escalaapi.settings.CorpsSettingsService;
import pt.isep.escala.escalaapi.trace.TraceId;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityDeclared;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods;

/**
 * Cover requests (SCRUM-72). When a slot opens, every other member with its function is checked by the eligibility
 * rules in elegibilidade-worker (AvaliacaoPedida, purpose COVER; ADR 0007), with their own unavailability and shifts
 * near it. Only the members the rules accept are asked: "free and qualified" is the slot's function plus what the rules
 * check, so no rule is repeated here. The supervisor is told when the slot opens, when nobody is free and qualified,
 * and when nobody accepts in time.
 */
@Service
class CoverRequestService {

	// The unavailability and the other shifts sent with each check, around the shift (as for SCRUM-171)
	private static final Duration NEARBY = Duration.ofDays(1);

	// The shift of a piquete without start and end (the walking skeleton): its slot's start and a day
	private static final Duration WHOLE_DAY = Duration.ofDays(1);

	private static final List<CoverRequest.Status> UNDECIDED = List.of(CoverRequest.Status.OPEN,
			CoverRequest.Status.AWAITING);

	private static final Logger log = LoggerFactory.getLogger(CoverRequestService.class);

	private final CoverRequestRepository requests;
	private final CoverOfferRepository offers;
	private final SlotRepository slots;
	private final AssignmentRepository assignments;
	private final MemberRepository members;
	private final UnavailabilityPeriods unavailabilities;
	private final AvaliacaoPedidaFactory pedidos;
	private final OutboxEventRepository outbox;
	private final Notifications notifications;
	private final EvaluationMetrics metrics;
	private final Clock clock;
	private final CoverDeadline deadline;
	private final CoverOverloadWarnings overload;
	private final CorpsSettingsService settings;

	@SuppressWarnings("java:S107") // The requests, the slots and members, their periods, the broker, the alerts and the settings
	CoverRequestService(CoverRequestRepository requests, CoverOfferRepository offers, SlotRepository slots,
			AssignmentRepository assignments, MemberRepository members, UnavailabilityPeriods unavailabilities,
			AvaliacaoPedidaFactory pedidos, OutboxEventRepository outbox, Notifications notifications,
			EvaluationMetrics metrics, Clock clock,
			@Value("${escala.cover.no-acceptance-after:PT30M}") Duration noAcceptanceAfter,
			@Value("${escala.cover.alert-before-shift:PT2H}") Duration alertBeforeShift, CoverOverloadWarnings overload,
			CorpsSettingsService settings) {
		this.requests = requests;
		this.offers = offers;
		this.slots = slots;
		this.assignments = assignments;
		this.members = members;
		this.unavailabilities = unavailabilities;
		this.pedidos = pedidos;
		this.outbox = outbox;
		this.notifications = notifications;
		this.metrics = metrics;
		this.clock = clock;
		this.deadline = new CoverDeadline(noAcceptanceAfter, alertBeforeShift);
		this.overload = overload;
		this.settings = settings;
	}

	/**
	 * Opens a slot whose member can't come (SCRUM-71): their assignment is cancelled, a cover request is made, the
	 * supervisor is told, and every other member with the slot's function is checked. A slot that already has an open
	 * request keeps it, so a second "I can't come" asks nobody twice. Runs in the caller's transaction.
	 *
	 * @param openedAt when the member said they can't come, or when the deadline to answer passed
	 */
	@Transactional
	UUID open(UUID slotId, CoverRequest.Reason reason, Instant openedAt) {
		Slot slot = slots.findById(slotId).orElseThrow(() -> new NoSuchElementException("Slot not found: " + slotId));
		return requests.findBySlotIdAndStatus(slotId, CoverRequest.Status.OPEN).map(CoverRequest::getId)
				.orElseGet(() -> create(slot, reason, openedAt));
	}

	private UUID create(Slot slot, CoverRequest.Reason reason, Instant openedAt) {
		Piquete piquete = slot.getPiquete();
		Instant start = piquete.getStartsAt() != null ? piquete.getStartsAt() : slot.getShiftStartsAt();
		Instant end = piquete.getEndsAt() != null ? piquete.getEndsAt() : start.plus(WHOLE_DAY);
		List<Assignment> held = assignments.findBySlotIdAndStatus(slot.getId(), Assignment.Status.CONFIRMED);
		held.forEach(Assignment::cancel);
		UUID vacated = held.isEmpty() ? null : held.get(0).getMemberId();
		CoverRequest request = requests.saveAndFlush(new CoverRequest(UUID.randomUUID(), slot.getId(), piquete.getId(),
				slot.getRole(), start, end, vacated, reason, openedAt));
		tellSupervisors(request, NotificationType.SLOT_OPENED, reason.name());

		List<Member> candidates = candidates(request);
		candidates.forEach(member -> check(request, slot, member));
		if (log.isInfoEnabled()) {
			log.info("cover request opened id={} slotId={} role={} reason={} candidates={} traceId={}", request.getId(),
					slot.getId(), slot.getRole(), reason, candidates.size(), TraceId.current());
		}
		if (candidates.isEmpty()) {
			escalateWhenNobodyIsLeft(request);
		}
		return request.getId();
	}

	/** Every other member with the slot's function; the rules decide the rest. */
	List<Member> candidates(CoverRequest request) {
		ServiceFunction function = ServiceFunction.valueOf(request.getRole().name());
		return members.findAll().stream()
				.filter(member -> member.getFunctions().contains(function))
				.filter(member -> !member.getId().equals(request.getVacatedMemberId()))
				.toList();
	}

	/** One AvaliacaoPedida (purpose COVER) for the member, through the outbox, in the same transaction as the offer. */
	private void check(CoverRequest request, Slot slot, Member member) {
		List<ConfirmedShift> others = othersNear(request, member.getId());
		CoverOffer offer = offers.save(new CoverOffer(checkId(request, slot, member, others), request.getId(),
				member.getId(), clock.instant()));
		ask(offer, request, slot, member, others);
	}

	/**
	 * The id of the check, made from the facts sent, as for a swap (SCRUM-187): any change to them, also to the corps'
	 * limits, gives another one (SCRUM-238). Not from which slot it is, as the request can go on for an alike one
	 * (SCRUM-205). With its purpose, so that it is never the id of a direct check of the same facts (SCRUM-86).
	 */
	private UUID checkId(CoverRequest request, Slot slot, Member member, List<ConfirmedShift> others) {
		String facts = pedidos.facts(pedido(request.getId(), AvaliacaoPedidaFactory.PURPOSE_COVER, request.getId(), request,
				slot, member, others)).replace(request.getSlotId().toString(), "");
		return UUID.nameUUIDFromBytes((AvaliacaoPedidaFactory.PURPOSE_COVER + request.getId() + facts)
				.getBytes(StandardCharsets.UTF_8));
	}

	List<ConfirmedShift> othersNear(CoverRequest request, UUID memberId) {
		return assignments.confirmedNear(memberId, request.getStartsAt(), request.getEndsAt());
	}

	private void ask(CoverOffer offer, CoverRequest request, Slot slot, Member member, List<ConfirmedShift> others) {
		UUID eventId = UUID.randomUUID();
		outbox.save(new OutboxEvent(eventId, PiqueteService.ROUTING_AVALIACAO_PEDIDA,
				pedido(eventId, AvaliacaoPedidaFactory.PURPOSE_COVER, offer.getId(), request, slot, member, others),
				Instant.now()));
		metrics.requested(AvaliacaoPedidaFactory.PURPOSE_COVER);
	}

	/** The AvaliacaoPedida of a member for the slot of this request, with the facts of now and these other shifts. */
	String pedido(UUID eventId, String purpose, UUID checkId, CoverRequest request, Slot slot, Member member,
			List<ConfirmedShift> others) {
		Instant from = request.getStartsAt().minus(NEARBY);
		Instant to = request.getEndsAt().plus(NEARBY);
		List<AvaliacaoPedidaFactory.Period> away = unavailabilities.overlapping(member.getId(), from, to).stream()
				.map(each -> new AvaliacaoPedidaFactory.Period(each.startsAt(), each.endsAt()))
				.toList();
		List<AvaliacaoPedidaFactory.Shift> onDuty = others.stream().map(ConfirmedShift::shift).toList();
		// A cover of a slot that requires TAS or a licence class asks it of the member too
		return pedidos.payload(eventId, purpose, checkId, request.getSlotId(),
				new AvaliacaoPedidaFactory.Shift(request.getStartsAt(), request.getEndsAt(), slot.getPiquete().getPeriod()),
				slot.requirements(), member, away, onDuty);
	}

	/**
	 * Checks the member again for this cover when their shifts near it (SCRUM-204), the corps' limits or any other fact
	 * (SCRUM-238) are no longer those they were checked with: the rules stay in the worker (ADR 0007). True when it asked:
	 * until the answer is back, the cover can't be accepted nor approved.
	 */
	boolean checkAgainIfShiftsChanged(CoverRequest request, CoverOffer offer) {
		List<ConfirmedShift> others = othersNear(request, offer.getMemberId());
		Slot slot = slots.findById(request.getSlotId()).orElseThrow();
		Member member = members.findById(offer.getMemberId()).orElseThrow();
		UUID checkId = checkId(request, slot, member, others);
		if (checkId.equals(offer.getId())) {
			return false;
		}
		// While another member's acceptance waits, being asked again is told only if it is rejected (reoffer)
		CoverOffer again = offer.checkedAgain(checkId, request.isOpen(), clock.instant());
		offers.delete(offer);
		offers.flush(); // One offer for each member on a request
		ask(offers.save(again), request, slot, member, others);
		log.info("cover checked again, the facts changed coverRequestId={} offerId={}", request.getId(), checkId);
		return true;
	}

	/**
	 * The worker's answer for a cover offer (from AvaliacaoConcluida). The member is asked when the rules accept them;
	 * when the last answer is back and nobody was asked, the supervisor is alerted, at once unless the corps set a wait
	 * (SCRUM-72 AC3, SCRUM-86 AC1). False when
	 * the assignmentId is not a cover offer, or it was already answered.
	 */
	@Transactional
	boolean onEvaluated(UUID offerId, String result, List<String> violatedRules, String engineVersion) {
		return offers.findById(offerId).map(offer -> {
			CoverRequest request = requests.findById(offer.getCoverRequestId()).orElseThrow();
			Instant now = clock.instant();
			boolean askedBefore = offer.getOfferedAt() != null;
			boolean applied = "FAILED".equals(result)
					? offer.failed(now)
					: offer.evaluated(result, String.join(",", violatedRules), engineVersion, now,
							request.isOpen() || request.isAwaiting());
			if (!applied) {
				return false;
			}
			// While another member's acceptance waits for the supervisor, the member is asked only if it is rejected
			if (offer.isOffered() && request.isOpen() && !askedBefore) {
				notifications.cover(offer.getMemberId(), NotificationType.COVER_REQUESTED, week(request),
						request.getPiqueteId(), request.getStartsAt(), request.getEndsAt(), request.getId(),
						request.getRole().name(), null);
				log.info("cover offered coverRequestId={} offerId={}", request.getId(), offer.getId());
			}
			escalateWhenNobodyIsLeft(request);
			return true;
		}).orElse(false);
	}

	/**
	 * The member's facts changed after they were checked (ADR 0021): their offers for open requests, and for those
	 * waiting for the supervisor (SCRUM-74), whose shift
	 * overlaps [from, to), waiting for the check or already made, are withdrawn, so accepting answers 409 with the
	 * reason. A request left with nobody asked nor being checked alerts the supervisor (SCRUM-72 AC3). A member now
	 * ON_DUTY is checked again for their other covers near that shift (SCRUM-204). Runs in the caller's transaction.
	 */
	@Transactional
	void withdraw(UUID memberId, Instant from, Instant to, CoverOffer.Withdrawal why) {
		withdrawOffers(memberId, from, to, why);
	}

	/**
	 * Members now on these shifts, from a published week (see {@link #nowOnDuty}). First, the covers of the slots they
	 * hold are closed: the supervisor is not alerted that nobody is left to cover a slot they have just filled.
	 */
	@EventListener
	@Transactional
	public void onDuty(Assignment.Confirmed confirmed) {
		closeFilled(confirmed.assignments());
		nowOnDuty(confirmed.assignments());
	}

	/**
	 * A publication put these members on their slots (SCRUM-205). A cover of one of those slots still to be decided is
	 * closed, so that nobody else can accept it nor be approved for it. When the shift still has an alike slot open, the
	 * request goes on for that one: the publication gives the slots of a group in their order, whoever left which. The
	 * publication holds these requests, so an acceptance is stored before it or waits for it.
	 */
	private void closeFilled(List<Assignment> given) {
		Map<UUID, UUID> holders = given.stream()
				.collect(Collectors.toMap(Assignment::getSlotId, Assignment::getMemberId));
		requests.findBySlotIdInAndStatusIn(holders.keySet(), UNDECIDED).forEach(request -> {
			UUID holder = holders.get(request.getSlotId());
			openAlike(request).ifPresentOrElse(slot -> {
				request.moveTo(slot.getId());
				log.info("cover request goes on for an alike slot id={} slotId={}", request.getId(), slot.getId());
			}, () -> close(request, holder));
		});
	}

	// An open slot of the same shift that asks for the same, with no cover request of its own
	private Optional<Slot> openAlike(CoverRequest request) {
		Slot filled = slots.findById(request.getSlotId()).orElseThrow();
		return filled.getPiquete().getSlots().stream()
				.filter(slot -> slot.getStatus() == SlotStatus.OPEN && slot.group().equals(filled.group()))
				.filter(slot -> requests.findBySlotIdInAndStatusIn(List.of(slot.getId()), UNDECIDED).isEmpty())
				.findFirst();
	}

	/**
	 * Told as when a colleague accepts first ({@link #tellFilled}), and whoever accepted and waited for the supervisor too.
	 * Not the member now on the slot: they are told of their shift, and this would say that someone else has it.
	 */
	private void close(CoverRequest request, UUID holder) {
		request.close();
		Set<UUID> told = new LinkedHashSet<>();
		if (request.getVacatedMemberId() != null) {
			told.add(request.getVacatedMemberId());
		}
		offers.findByCoverRequestId(request.getId()).stream()
				.filter(CoverOffer::isToldWhenClosed)
				.forEach(offer -> told.add(offer.getMemberId()));
		told.remove(holder);
		tellCovered(request, told);
		log.info("cover request closed, a publication filled the slot id={} slotId={}", request.getId(),
				request.getSlotId());
	}

	/**
	 * They are no longer asked to cover another shift at the same time (ON_DUTY, ADR 0021), and are checked again for
	 * those near them (SCRUM-204). In the order of the members, whose offers are held one after another.
	 */
	private void nowOnDuty(List<Assignment> given) {
		given.stream().sorted(Comparator.comparing(Assignment::getMemberId))
				.forEach(assignment -> withdrawOffers(assignment.getMemberId(), assignment.getStartsAt(),
						assignment.getEndsAt(), CoverOffer.Withdrawal.ON_DUTY));
	}

	/**
	 * A swap gives a shift without saying so here: found within a minute, it does the same (SCRUM-204). Accepting and
	 * approving don't depend on it, as they compare the shifts themselves.
	 */
	@Scheduled(fixedDelayString = "${escala.cover.check-ms:60000}", initialDelayString = "${escala.cover.check-ms:60000}")
	@Transactional
	public void checkAfterSwaps() {
		nowOnDuty(offers.findShiftsGivenSinceChecked(UNDECIDED));
	}

	/** A new unavailability withdraws the member's cover offers at that time (SCRUM-73, ADR 0021). */
	@EventListener
	@Transactional
	public void onUnavailability(UnavailabilityDeclared declared) {
		withdrawOffers(declared.memberId(), declared.startsAt(), declared.endsAt(), CoverOffer.Withdrawal.UNAVAILABLE);
	}

	private void withdrawOffers(UUID memberId, Instant from, Instant to, CoverOffer.Withdrawal why) {
		offers.holdOffersOf(memberId);
		Instant now = clock.instant();
		List<CoverOffer> found = offers.findOverlapping(memberId,
				List.of(CoverOffer.Status.CHECKING, CoverOffer.Status.OFFERED), UNDECIDED, from, to);
		for (CoverOffer offer : found) {
			if (offer.withdraw(why, now)) {
				log.info("cover offer withdrawn coverRequestId={} offerId={} reason={}", offer.getCoverRequestId(),
						offer.getId(), why);
				// One waiting for the supervisor is escalated only if it is rejected and nobody is left (reoffer)
				requests.findById(offer.getCoverRequestId()).filter(CoverRequest::isOpen)
						.ifPresent(this::escalateWhenNobodyIsLeft);
			}
		}
		if (why == CoverOffer.Withdrawal.ON_DUTY) {
			// Those left near the shift, also one that waits for the supervisor: a shift matters to the check of another
			// exactly when the other matters to its own (OtherShiftsWindow)
			offers.findOverlapping(memberId,
					List.of(CoverOffer.Status.CHECKING, CoverOffer.Status.OFFERED, CoverOffer.Status.ACCEPTED), UNDECIDED,
					OtherShiftsWindow.from(from), OtherShiftsWindow.to(to))
					.forEach(offer -> checkAgainIfShiftsChanged(requests.findById(offer.getCoverRequestId()).orElseThrow(), offer));
		}
	}

	/**
	 * The slot is covered (SCRUM-73 AC1): the member who couldn't come, the others still asked and the supervisors are
	 * told. Not the member who accepted: the answer to their tap says it.
	 */
	void tellFilled(CoverRequest request) {
		Set<UUID> told = new LinkedHashSet<>();
		if (request.getVacatedMemberId() != null) {
			told.add(request.getVacatedMemberId());
		}
		offers.findByCoverRequestId(request.getId()).stream()
				.filter(CoverOffer::isOffered)
				.forEach(offer -> told.add(offer.getMemberId()));
		tellCovered(request, told);
		overload.afterFilled(request);
	}

	private void tellCovered(CoverRequest request, Set<UUID> told) {
		told.forEach(member -> notifications.cover(member, NotificationType.COVER_FILLED, week(request),
				request.getPiqueteId(), request.getStartsAt(), request.getEndsAt(), request.getId(),
				request.getRole().name(), null));
		tellSupervisors(request, NotificationType.COVER_FILLED, null);
	}

	/**
	 * The supervisor rejected a member's acceptance (SCRUM-74 AC4, UC05 3a): the request goes back to the other members
	 * asked, who are told again. When nobody is left, the supervisor is alerted (SCRUM-72 AC3).
	 */
	void reoffer(CoverRequest request) {
		offers.findByCoverRequestId(request.getId()).stream()
				.filter(CoverOffer::isOffered)
				.forEach(offer -> notifications.cover(offer.getMemberId(), NotificationType.COVER_REQUESTED, week(request),
						request.getPiqueteId(), request.getStartsAt(), request.getEndsAt(), request.getId(),
						request.getRole().name(), null));
		escalateWhenNobodyIsLeft(request);
	}

	/**
	 * Alerts the supervisor when nobody accepted a cover request in time (SCRUM-72 AC4), or when nobody was left to ask
	 * for the corps' wait (SCRUM-86 AC1), and closes the requests whose shift has started.
	 */
	@Scheduled(fixedDelayString = "${escala.cover.check-ms:60000}", initialDelayString = "${escala.cover.check-ms:60000}")
	@Transactional
	public void checkDeadlines() {
		if (!requests.tryLock("cover-deadlines")) {
			return;
		}
		Instant now = clock.instant();
		for (CoverRequest request : requests.findByStatus(CoverRequest.Status.OPEN)) {
			if (!now.isBefore(request.getStartsAt())) {
				request.close();
				log.info("cover request closed, the shift started id={}", request.getId());
			} else if (request.getNobodyLeftSince() != null) {
				escalateWhenNobodyIsLeft(request);
			} else if (request.getEscalation() == null
					&& deadline.hasPassed(request.getOpenedAt(), request.getStartsAt(), now)) {
				escalate(request, CoverRequest.Escalation.NO_ACCEPTANCE);
			}
		}
		// SCRUM-74: an acceptance still waiting for the supervisor when the shift starts is never applied
		for (CoverRequest request : requests.findByStatus(CoverRequest.Status.AWAITING)) {
			if (!now.isBefore(request.getStartsAt())) {
				request.close();
				log.info("cover request closed, the shift started before the supervisor decided id={}", request.getId());
			}
		}
	}

	// Nobody is asked nor being checked any more: nobody can cover (SCRUM-72 AC3). Someone may be again within the corps'
	// wait, for example once a member's changed shifts are checked
	private void escalateWhenNobodyIsLeft(CoverRequest request) {
		if (!request.isOpen() || request.getEscalation() != null) {
			return;
		}
		Instant now = clock.instant();
		request.nobodyLeft(offers.findByCoverRequestId(request.getId()).stream()
				.noneMatch(offer -> offer.isChecking() || offer.isOffered()), now);
		if (request.getNobodyLeftSince() != null && !now.isBefore(deadline.ofNobodyLeft(request.getNobodyLeftSince(),
				settings.coverAlertWait(), request.getOpenedAt(), request.getStartsAt()))) {
			escalate(request, CoverRequest.Escalation.NO_CANDIDATES);
		}
	}

	private void escalate(CoverRequest request, CoverRequest.Escalation why) {
		if (request.escalate(why, clock.instant())) {
			tellSupervisors(request, NotificationType.COVER_ESCALATED, why.name());
			log.info("cover request escalated to the supervisor id={} escalation={}", request.getId(), why);
		}
	}

	private void tellSupervisors(CoverRequest request, NotificationType type, String reason) {
		members.findByActiveTrue().stream()
				.filter(member -> member.getAccessRole() == AccessRole.SUPERVISOR)
				.forEach(supervisor -> notifications.cover(supervisor.getId(), type, week(request),
						request.getPiqueteId(), request.getStartsAt(), request.getEndsAt(), request.getId(),
						request.getRole().name(), reason));
	}

	// The ISO week of the shift, as the notifications carry it ("2026-W49"), on the Lisbon calendar
	static String week(CoverRequest request) {
		LocalDate day = request.getStartsAt().atZone(PiqueteService.LISBON).toLocalDate();
		return "%d-W%02d".formatted(day.get(IsoFields.WEEK_BASED_YEAR), day.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
	}
}
