package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.EntityManager;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.metrics.EvaluationMetrics;
import pt.isep.escala.escalaapi.notification.NotificationType;
import pt.isep.escala.escalaapi.notification.Notifications;
import pt.isep.escala.escalaapi.outbox.OutboxEvent;
import pt.isep.escala.escalaapi.outbox.OutboxEventRepository;
import pt.isep.escala.escalaapi.piquete.PublicationPlan.PlannedShift;
import pt.isep.escala.escalaapi.piquete.PublicationPlan.PlannedSlot;
import pt.isep.escala.escalaapi.trace.TraceId;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods;
import pt.isep.escala.escalaapi.validation.InvalidRequestException;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;
import tools.jackson.databind.ObjectMapper;

/**
 * Publishes a weekly schedule
 *
 * The supervisor attempts to publish the whole week. Shifts are checked as they are.
 * 
 * Each member on a shift is a PROPOSED assignment, and the eligibility rules in elegibilidade-worker check it. 
 * Publication is CHECKING.</li>
 * 
 * When the last answer arrives: if any member was refused (RN01, RN02, RN05, RN06), could not be checked, or a shift has
 * nobody on it, the publication is BLOCKED with those conflicts and nothing changes. A refusal that a direct assignment
 * already overrode does not block (SCRUM-86, ADR 0023).
 * 
 * Otherwise the week is applied as it was checked, the assignments are CONFIRMED, and the members are notified in the 
 * same transaction.
 *
 * A shift that is short on people, but that has at least one member can still be published
 *
 * Members accept covers and swaps while the supervisor edits the week and while it is checked (SCRUM-202). A shift the
 * supervisor did not change is left as it is, with whoever took it that way. One they changed or deleted, or that
 * another publication changed, is published only if the people on it are those the supervisor last saw. Both are decided
 * again when the last answer arrives.
 */
@Service
class WeekPublicationService {

	// Range of time to check for unavailability periods around a shift start and end times
	private static final Duration NEARBY = Duration.ofDays(1);

	private static final String SHIFTS = "shifts";
	private static final String REQUIRED = "required";
	private static final String DUPLICATE = "duplicate";
	private static final String INVALID = "invalid";

	private static final Logger log = LoggerFactory.getLogger(WeekPublicationService.class);

	private final PiqueteRepository piquetes;
	private final AssignmentRepository assignments;
	private final WeekPublicationRepository publications;
	private final MemberRepository members;
	private final UnavailabilityPeriods unavailabilities;
	private final AvaliacaoPedidaFactory pedidos;
	private final OutboxEventRepository outbox;
	private final EvaluationMetrics metrics;
	private final Notifications notifications;
	private final PiqueteService piqueteService;
	private final ObjectMapper objectMapper;
	private final Clock clock;
	private final ApplicationEventPublisher events;
	private final EntityManager entityManager;
	private final ExceptionalAssignments exceptional;

	@SuppressWarnings("java:S107")
	WeekPublicationService(PiqueteRepository piquetes, AssignmentRepository assignments,
			WeekPublicationRepository publications, MemberRepository members, UnavailabilityPeriods unavailabilities,
			AvaliacaoPedidaFactory pedidos, OutboxEventRepository outbox, EvaluationMetrics metrics,
			Notifications notifications, PiqueteService piqueteService, ObjectMapper objectMapper, Clock clock,
			ApplicationEventPublisher events, EntityManager entityManager, ExceptionalAssignments exceptional) {
		this.piquetes = piquetes;
		this.assignments = assignments;
		this.publications = publications;
		this.members = members;
		this.unavailabilities = unavailabilities;
		this.pedidos = pedidos;
		this.outbox = outbox;
		this.metrics = metrics;
		this.notifications = notifications;
		this.piqueteService = piqueteService;
		this.objectMapper = objectMapper;
		this.clock = clock;
		this.events = events;
		this.entityManager = entityManager;
		this.exceptional = exceptional;
	}

	/**
	 * Publishes a week of shifts, with the members on them. The week is checked as it is
	 */
	@Transactional
	PublicationResponse publish(PublicationRequest request, UUID supervisorId) {
		IsoWeek week = week(request);
		Instant now = clock.instant();
		String weekText = request.week();
		// First, as it waits for one being published right now: the shifts read next are those it leaves
		publications.findByWeekAndStatus(weekText, WeekPublication.Status.CHECKING).forEach(older -> {
			older.superseded(now);
			assignments.findByPublicationId(older.getId()).forEach(Assignment::cancel);
		});
		LocalDate today = piqueteService.today();
		Map<UUID, Piquete> changeable = changeable(week, today);
		check(request, week, today, changeable);
		if (request.shifts().isEmpty()) {
			// Only deletes: with nobody to check, it is published right here, from what is read next
			holdAcceptances(changeable.keySet());
		}
		Crews crews = crews(changeable.values());
		PublicationPlan plan = plan(request, changeable, crews);
		WeekPublication publication = publications.save(
				new WeekPublication(UUID.randomUUID(), weekText, supervisorId, objectMapper.writeValueAsString(plan), now));
		boolean nobodyOnAnyShift = !plan.shifts().isEmpty() && plan.shifts().stream().allMatch(PlannedShift::empty);
		if (nobodyOnAnyShift || !changedShifts(plan, crews).isEmpty()) {
			// Nobody is checked for a week that can't be published
			publication.blocked(now);
			log.info("week publication blocked id={} week={}", publication.getId(), weekText);
			return response(publication);
		}

		List<Assignment> proposed = new ArrayList<>();
		for (PlannedShift shift : plan.shifts()) {
			for (PlannedSlot slot : shift.slots()) {
				if (slot.memberId() != null) {
					proposed.add(new Assignment(UUID.randomUUID(), publication.getId(), shift.piqueteId(), slot.slotId(),
							slot.memberId(), slot.role(), shift.startsAt(), shift.endsAt(), now));
				}
			}
		}
		assignments.saveAll(proposed);
		Set<UUID> managed = managed(plan);
		proposed.forEach(assignment -> queueEvaluation(assignment, plan, managed));
		if (log.isInfoEnabled()) {
			log.info("week publication requested id={} week={} shifts={} assignments={} traceId={}", publication.getId(),
					weekText, plan.shifts().size(), proposed.size(), TraceId.current());
		}
		if (proposed.isEmpty()) {
			finish(publication);
		}
		return response(publication);
	}

	/**
	 * Checks a drafted week without publishing it
	 * 
	 * Draft is saved only when it could be published as it is
	 */
	@Transactional(readOnly = true)
	void validate(PublicationRequest request) {
		IsoWeek week = week(request);
		LocalDate today = piqueteService.today();
		check(request, week, today, changeable(week, today));
	}

	@Transactional(readOnly = true)
	Optional<PublicationResponse> get(UUID id) {
		return publications.findById(id).map(this::response);
	}

	/**
	 * The worker's answer for an assignment of a publication.
	 * 
	 * The last answer of a CHECKING publication publishes or blocks the week.
	 */
	@Transactional
	boolean onEvaluated(UUID assignmentId, String result, List<String> violatedRules, List<String> overridableRules,
			String engineVersion, Instant occurredAt, UUID eventId) {
		Optional<Assignment> found = assignments.findById(assignmentId);
		if (found.isEmpty() || found.get().getPublicationId() == null) {
			return false;
		}
		WeekPublication publication = publications.lockById(found.get().getPublicationId()).orElseThrow();
		Assignment assignment = found.get();
		boolean applied = "FAILED".equals(result)
				? assignment.failed(occurredAt)
				: assignment.evaluated(result, violatedRules, engineVersion, occurredAt, eventId);
		if (applied) {
			assignment.overridable(overridableRules);
		}
		if (applied && publication.isChecking()
				&& assignments.countByPublicationIdAndEvaluationState(publication.getId(),
						Assignment.EvaluationState.PENDING) == 0) {
			finish(publication);
		}
		return applied;
	}

	// Finish the publication check. Publish the week, or block it with its conflicts.
	private void finish(WeekPublication publication) {
		PublicationPlan plan = plan(publication);
		holdAcceptances(managed(plan));
		Map<UUID, Piquete> existing = piquetes.findAllById(managed(plan)).stream()
				.collect(Collectors.toMap(Piquete::getId, Function.identity()));
		Crews crews = crews(existing.values());
		List<Assignment> checked = assignments.findByPublicationId(publication.getId());
		Instant now = clock.instant();
		if (!conflicts(plan, checked, crews).isEmpty()) {
			publication.blocked(now);
			checked.forEach(Assignment::cancel);
			log.info("week publication blocked id={} week={}", publication.getId(), publication.getWeek());
			return;
		}
		apply(publication, plan, checked, existing, crews, now);
	}

	// The week as it was checked: shifts, slots and who holds them; then who must be told. On a kept shift, the people,
	// the covers and the swaps stay as they are; its slots are only marked as published, held or open, with its times.
	private void apply(WeekPublication publication, PublicationPlan plan, List<Assignment> checked,
			Map<UUID, Piquete> existing, Crews crews, Instant now) {
		boolean firstPublication = !publications.existsByWeekAndStatus(publication.getWeek(),
				WeekPublication.Status.PUBLISHED);
		Map<Boolean, List<Assignment>> holdersByKept = crews.holders().values().stream()
				.flatMap(List::stream)
				.map(Holder::assignment)
				.collect(Collectors.partitioningBy(assignment -> plan.keeps(assignment.getPiqueteId())));
		List<Assignment> previous = holdersByKept.get(false);
		Map<Boolean, List<Assignment>> checkedByKept = checked.stream()
				.collect(Collectors.partitioningBy(assignment -> plan.keeps(assignment.getPiqueteId())));
		List<Assignment> applied = checkedByKept.get(false);

		Map<MemberOnShift, Slot.Confirmation> confirmations = confirmations(previous, existing.values());
		plan.deleted().stream().map(existing::get).filter(Objects::nonNull).forEach(piquetes::delete);
		Set<UUID> held = applied.stream().map(Assignment::getSlotId).collect(Collectors.toSet());
		for (PlannedShift shift : plan.shifts()) {
			if (plan.keeps(shift.piqueteId())) {
				Set<UUID> heldNow = crews.on(shift.piqueteId()).stream()
						.map(holder -> holder.assignment().getSlotId())
						.collect(Collectors.toSet());
				existing.get(shift.piqueteId()).getSlots().forEach(slot -> {
					slot.setShiftStartsAt(shift.startsAt());
					slot.published(heldNow.contains(slot.getId()));
				});
				continue;
			}
			Piquete piquete = existing.get(shift.piqueteId());
			if (piquete == null) {
				piquete = new Piquete(shift.piqueteId(), shift.dutyDate());
			}
			piquete.schedule(shift.dutyDate(), shift.period(), shift.startsAt(), shift.endsAt(), shift.slots().size());
			piquete.requireDriverLicence(shift.driverLicenceClass());
			Map<UUID, Slot> current = piquete.getSlots().stream().collect(Collectors.toMap(Slot::getId, Function.identity()));
			Set<UUID> planned = shift.slots().stream().map(PlannedSlot::slotId).collect(Collectors.toSet());
			current.values().stream().filter(slot -> !planned.contains(slot.getId())).toList().forEach(piquete::removeSlot);
			for (PlannedSlot planSlot : shift.slots()) {
				Slot slot = current.get(planSlot.slotId());
				if (slot == null) {
					slot = new Slot(planSlot.slotId(), planSlot.group(), SlotStatus.OPEN, UUID.randomUUID(),
							shift.startsAt());
					piquete.addSlot(slot);
				} else {
					// A slot kept from an earlier publication follows the shift's real start (SCRUM-178)
					slot.setShiftStartsAt(shift.startsAt());
				}
				slot.published(held.contains(slot.getId()));
				if (planSlot.memberId() != null) {
					slot.setConfirmation(confirmations.getOrDefault(new MemberOnShift(planSlot.memberId(), piquete.getId()),
							Slot.Confirmation.NOT_ASKED));
				}
			}
			piquetes.save(piquete);
		}
		previous.forEach(Assignment::cancel);
		events.publishEvent(new Assignment.Cancelled(previous));
		checkedByKept.get(true).forEach(Assignment::cancel);
		applied.forEach(assignment -> assignment.confirm(now));
		// A member now on a shift is no longer asked to cover another at the same time (SCRUM-73, ADR 0021)
		events.publishEvent(new Assignment.Confirmed(applied));
		publication.published(now);
		notifyMembers(publication.getWeek(), firstPublication, previous, applied, holdersByKept.get(true),
				Set.copyOf(plan.deleted()));
		correctTimes(publication.getWeek(), holdersByKept.get(true), checkedByKept.get(true));
		log.info("week published id={} week={} assignments={} keptShifts={} firstPublication={}", publication.getId(),
				publication.getWeek(), applied.size(), plan.kept().size(), firstPublication);
	}

	/**
	 * What each member answered about their shift, before the publication: who stays on it keeps their answer, also on
	 * another slot, and anyone else is asked (SCRUM-222). Of two members on one slot, it is not known which one was asked.
	 */
	private static Map<MemberOnShift, Slot.Confirmation> confirmations(List<Assignment> holders,
			Collection<Piquete> shifts) {
		Map<UUID, Slot> slots = shifts.stream()
				.flatMap(shift -> shift.getSlots().stream())
				.collect(Collectors.toMap(Slot::getId, Function.identity()));
		Map<MemberOnShift, Slot.Confirmation> confirmations = new HashMap<>();
		holders.stream().collect(Collectors.groupingBy(Assignment::getSlotId)).forEach((slot, onSlot) -> {
			if (onSlot.size() == 1) {
				Assignment holder = onSlot.getFirst();
				confirmations.put(new MemberOnShift(holder.getMemberId(), holder.getPiqueteId()),
						slots.get(slot).getConfirmation());
			}
		});
		return confirmations;
	}

	/**
	 * The first publication of a week tells every member on it how many shifts they have
	 */
	private void notifyMembers(String week, boolean firstPublication, List<Assignment> previous,
			List<Assignment> current, List<Assignment> kept, Set<UUID> deleted) {
		if (firstPublication) {
			Stream.concat(current.stream(), kept.stream())
					.collect(Collectors.groupingBy(Assignment::getMemberId, LinkedHashMap::new,
							Collectors.mapping(Assignment::getPiqueteId, Collectors.toSet())))
					.forEach((member, shiftsOfMember) -> notifications.weeklySchedulePublished(member, week, shiftsOfMember.size()));
			return;
		}
		Map<MemberOnShift, Assignment> before = byMemberOnShift(previous);
		Map<MemberOnShift, Assignment> after = byMemberOnShift(current);
		after.forEach((key, now) -> {
			Assignment then = before.get(key);
			if (then == null) {
				notifications.shift(key.memberId(), NotificationType.ADDED_TO_SHIFT, week, key.piqueteId(),
						now.getStartsAt(), now.getEndsAt());
			} else if (!then.getStartsAt().equals(now.getStartsAt()) || !then.getEndsAt().equals(now.getEndsAt())) {
				notifications.timesChanged(key.memberId(), week, key.piqueteId(), then.getStartsAt(), then.getEndsAt(),
						now.getStartsAt(), now.getEndsAt());
			}
		});
		before.forEach((key, then) -> {
			if (!after.containsKey(key)) {
				NotificationType type = deleted.contains(key.piqueteId())
						? NotificationType.SHIFT_CANCELLED
						: NotificationType.REMOVED_FROM_SHIFT;
				notifications.shift(key.memberId(), type, week, key.piqueteId(), then.getStartsAt(), then.getEndsAt());
			}
		});
	}

	/**
	 * Who accepted a cover asked for before the shift's times changed still has the old ones. Now checked for the new
	 * ones, they get them and are told.
	 */
	private void correctTimes(String week, List<Assignment> kept, List<Assignment> checked) {
		Map<MemberOnShift, Assignment> right = byMemberOnShift(checked);
		for (Assignment held : kept) {
			Assignment now = right.get(new MemberOnShift(held.getMemberId(), held.getPiqueteId()));
			if (now == null || (held.getStartsAt().equals(now.getStartsAt()) && held.getEndsAt().equals(now.getEndsAt()))) {
				continue;
			}
			entityManager.createQuery("UPDATE Assignment a SET a.startsAt = :startsAt, a.endsAt = :endsAt WHERE a.id = :id")
					.setParameter("startsAt", now.getStartsAt())
					.setParameter("endsAt", now.getEndsAt())
					.setParameter("id", held.getId())
					.executeUpdate();
			notifications.timesChanged(held.getMemberId(), week, held.getPiqueteId(), held.getStartsAt(), held.getEndsAt(),
					now.getStartsAt(), now.getEndsAt());
		}
	}

	private record MemberOnShift(UUID memberId, UUID piqueteId) {
	}

	private static Map<MemberOnShift, Assignment> byMemberOnShift(List<Assignment> list) {
		Map<MemberOnShift, Assignment> map = new LinkedHashMap<>();
		list.forEach(assignment -> map.putIfAbsent(
				new MemberOnShift(assignment.getMemberId(), assignment.getPiqueteId()), assignment));
		return map;
	}

	/**
	 * A member on a shift now, in which of its alike slots, whether they came to be there through a cover or a swap they
	 * accepted, and whether the week shows them: a slot can have two members, and then it shows only the last
	 */
	private record Holder(Assignment assignment, SlotGroup group, boolean accepted, boolean shown) {

		UUID memberId() {
			return assignment.getMemberId();
		}
	}

	/**
	 * Who is on each shift now, in the order of its slots, and who left one because they can't come or swapped it
	 */
	private record Crews(Map<UUID, List<Holder>> holders, Set<MemberOnShift> left) {

		List<Holder> on(UUID shift) {
			return holders.getOrDefault(shift, List.of());
		}
	}

	// A member in one of a shift's alike slots: which one of them does not matter
	private record OnShift(SlotGroup group, UUID memberId) {
	}

	/**
	 * The covers and swaps still to be decided on these shifts, held until the end of the transaction, before reading who
	 * is on the shifts: an acceptance being stored is waited for and then seen, and a later one waits for the publication
	 */
	private void holdAcceptances(Set<UUID> shifts) {
		if (shifts.isEmpty()) {
			return;
		}
		entityManager.createNativeQuery("""
				SELECT id FROM cover_request
				WHERE piquete_id IN (:shifts) AND status IN ('OPEN', 'AWAITING') ORDER BY id FOR UPDATE
				""").setParameter(SHIFTS, shifts).getResultList();
		entityManager.createNativeQuery("""
				SELECT id FROM swap_request
				WHERE status IN ('PENDING', 'AWAITING_APPROVAL')
				AND (requester_assignment_id IN (SELECT id FROM assignment WHERE piquete_id IN (:shifts))
				OR colleague_assignment_id IN (SELECT id FROM assignment WHERE piquete_id IN (:shifts)))
				ORDER BY id FOR UPDATE
				""").setParameter(SHIFTS, shifts).getResultList();
	}

	private Crews crews(Collection<Piquete> shifts) {
		List<UUID> ids = shifts.stream().map(Piquete::getId).toList();
		Map<UUID, SlotGroup> groups = new HashMap<>();
		Map<UUID, UUID> shiftOfSlot = new HashMap<>();
		shifts.forEach(shift -> shift.getSlots().forEach(slot -> {
			groups.put(slot.getId(), slot.group());
			shiftOfSlot.put(slot.getId(), shift.getId());
		}));
		// Before the requests: one accepted between the two reads is then known for whoever is on the shift
		List<Assignment> held = assignments.findByPiqueteIdInAndStatus(ids, Assignment.Status.CONFIRMED);
		Map<UUID, UUID> shown = new HashMap<>();
		held.forEach(assignment -> shown.put(assignment.getSlotId(), assignment.getId()));

		Set<MemberOnShift> came = new HashSet<>();
		Set<MemberOnShift> left = new HashSet<>();
		covers(ids).forEach(cover -> {
			came.add(new MemberOnShift(cover.getFilledByMemberId(), cover.getPiqueteId()));
			left.add(new MemberOnShift(cover.getVacatedMemberId(), cover.getPiqueteId()));
		});
		swaps(shiftOfSlot.keySet()).forEach(swap -> {
			UUID requesters = shiftOfSlot.get(swap.getRequesterSlotId());
			UUID colleagues = shiftOfSlot.get(swap.getColleagueSlotId());
			left.add(new MemberOnShift(swap.getRequesterId(), requesters));
			came.add(new MemberOnShift(swap.getColleagueId(), requesters));
			left.add(new MemberOnShift(swap.getColleagueId(), colleagues));
			came.add(new MemberOnShift(swap.getRequesterId(), colleagues));
		});
		return new Crews(held.stream()
				.map(assignment -> new Holder(assignment,
						groups.getOrDefault(assignment.getSlotId(), SlotGroup.of(assignment.getRole(), null)),
						came.contains(new MemberOnShift(assignment.getMemberId(), assignment.getPiqueteId())),
						assignment.getId().equals(shown.get(assignment.getSlotId()))))
				.sorted(Comparator.comparing(Holder::group, SlotGroup.ORDER))
				.collect(Collectors.groupingBy(holder -> holder.assignment().getPiqueteId())), left);
	}

	private List<CoverRequest> covers(Collection<UUID> shifts) {
		return entityManager.createQuery("SELECT cover FROM CoverRequest cover WHERE cover.piqueteId IN :shifts",
				CoverRequest.class).setParameter(SHIFTS, shifts).getResultList();
	}

	// The swaps applied on these slots
	private List<SwapRequest> swaps(Collection<UUID> slots) {
		return entityManager.createQuery("""
				SELECT swap FROM SwapRequest swap WHERE swap.status = :accepted
				AND (swap.requesterSlotId IN :slots OR swap.colleagueSlotId IN :slots)
				""", SwapRequest.class)
				.setParameter("accepted", SwapRequest.Status.ACCEPTED)
				.setParameter("slots", slots)
				.getResultList();
	}

	private static Set<OnShift> onShift(Collection<AssignedMember> assigned) {
		return assigned.stream()
				.map(each -> new OnShift(each.group(), each.memberId()))
				.collect(Collectors.toSet());
	}

	private static Set<OnShift> onShiftNow(List<Holder> holders, Predicate<Holder> which) {
		return holders.stream()
				.filter(which)
				.map(each -> new OnShift(each.group(), each.memberId()))
				.collect(Collectors.toSet());
	}

	private static Set<OnShift> planned(PlannedShift shift) {
		return shift.slots().stream()
				.filter(slot -> slot.memberId() != null)
				.map(slot -> new OnShift(slot.group(), slot.memberId()))
				.collect(Collectors.toSet());
	}

	/**
	 * The shifts the supervisor changed or deleted while someone else changed who is on them: those they changed in the
	 * order of the week, then those they deleted
	 */
	private List<PublicationConflict> changedShifts(PublicationPlan plan, Crews crews) {
		List<PublicationConflict> changed = new ArrayList<>();
		plan.shifts().stream()
				.filter(shift -> !shift.created() && !plan.keeps(shift.piqueteId()))
				.filter(shift -> changedMeanwhile(plan, shift.piqueteId(), planned(shift), crews))
				.forEach(shift -> changed.add(changedShift(shift.key(), shift.piqueteId(), shift.dutyDate(), crews)));
		plan.deleted().stream()
				.filter(shift -> changedMeanwhile(plan, shift, Set.of(), crews))
				.forEach(shift -> changed.add(changedShift(shift.toString(), shift,
						crews.on(shift).getFirst().assignment().getStartsAt().atZone(PiqueteService.LISBON).toLocalDate(),
						crews)));
		return changed;
	}

	/**
	 * Whether publishing these members on the shift would undo a change the supervisor has not seen. Without what they
	 * saw (a page from before SCRUM-202), what can't be undone is a cover or a swap a member accepted.
	 *
	 * Of two members on one slot the week shows only one, and the conflict names both: the supervisor may have seen
	 * either. One who accepted counts also when the week does not show them.
	 */
	private static boolean changedMeanwhile(PublicationPlan plan, UUID shift, Set<OnShift> planned, Crews crews) {
		List<Holder> now = crews.on(shift);
		Set<OnShift> current = onShiftNow(now, holder -> holder.shown() || holder.accepted());
		if (current.equals(planned)) {
			return false;
		}
		if (plan.seen() != null) {
			Set<OnShift> seen = onShift(plan.seen().getOrDefault(shift, List.of()));
			return !seen.equals(current) && !seen.equals(onShiftNow(now, holder -> true));
		}
		// In the same role: two members of a shift can swap their roles on it
		return now.stream().anyMatch(holder -> holder.accepted() && planned.stream().noneMatch(
				each -> each.memberId().equals(holder.memberId()) && each.group().role() == holder.group().role()));
	}

	private PublicationConflict changedShift(String key, UUID shift, LocalDate dutyDate, Crews crews) {
		List<Holder> now = crews.on(shift);
		Map<UUID, String> names = members.findAllById(now.stream().map(Holder::memberId).toList()).stream()
				.collect(Collectors.toMap(Member::getId, Member::getFullName));
		return new PublicationConflict(PublicationConflict.Type.SHIFT_CHANGED, key, shift, dutyDate, null, null, null, null,
				now.stream()
						.map(holder -> new MemberNow(holder.group().role(), holder.memberId(), names.get(holder.memberId()),
								holder.group().requiresTas() ? Boolean.TRUE : null))
						.toList());
	}

	/**
	 * The shifts that changed since the supervisor saw them; then, on the others, those with nobody on them and each
	 * member refused or not checked, in the order of the week
	 */
	private List<PublicationConflict> conflicts(PublicationPlan plan, List<Assignment> checked, Crews crews) {
		List<PublicationConflict> conflicts = new ArrayList<>(changedShifts(plan, crews));
		Set<UUID> changed = conflicts.stream().map(PublicationConflict::shiftId).collect(Collectors.toSet());
		Map<UUID, PlannedShift> shiftById = plan.shifts().stream()
				.filter(shift -> !changed.contains(shift.piqueteId()))
				.collect(Collectors.toMap(PlannedShift::piqueteId, Function.identity(), (a, b) -> a, LinkedHashMap::new));
		shiftById.values().stream()
				.filter(shift -> plan.keeps(shift.piqueteId()) ? crews.on(shift.piqueteId()).isEmpty() : shift.empty())
				.forEach(shift -> conflicts.add(new PublicationConflict(
						PublicationConflict.Type.EMPTY_SHIFT, shift.key(), shift.piqueteId(), shift.dutyDate(), null, null, null,
						null, null)));
		Set<UUID> gained = gainedAShift(plan, crews);
		Predicate<Assignment> overridden = exceptional.covering(checked, managed(plan));
		checked.stream()
				.filter(assignment -> shiftById.containsKey(assignment.getPiqueteId()))
				.filter(assignment -> stillPlanned(assignment, plan, crews))
				.sorted(Comparator.comparing(Assignment::getStartsAt))
				.forEach(assignment -> {
					boolean notChecked = assignment.getEvaluationState() == Assignment.EvaluationState.FAILED
							|| (!plan.keeps(assignment.getPiqueteId()) && gained.contains(assignment.getMemberId()));
					if (notChecked || (assignment.isRefused() && !overridden.test(assignment))) {
						conflicts.add(memberConflict(shiftById.get(assignment.getPiqueteId()), assignment, notChecked));
					}
				});
		return conflicts;
	}

	private static PublicationConflict memberConflict(PlannedShift shift, Assignment assignment, boolean notChecked) {
		return new PublicationConflict(
				notChecked ? PublicationConflict.Type.NOT_CHECKED : PublicationConflict.Type.INELIGIBLE,
				shift.key(), shift.piqueteId(), shift.dutyDate(), assignment.getMemberId(), assignment.getRole(),
				notChecked ? List.of() : assignment.getViolatedRules(),
				notChecked ? null : assignment.getEngineVersion(), null);
	}

	// On a kept shift the member may have left while they were checked: their answer no longer matters
	private static boolean stillPlanned(Assignment checked, PublicationPlan plan, Crews crews) {
		return !plan.keeps(checked.getPiqueteId())
				|| crews.on(checked.getPiqueteId()).stream()
						.anyMatch(holder -> holder.memberId().equals(checked.getMemberId()));
	}

	// The members who took a kept shift after the checks were asked for: any other shift of theirs was checked without it
	private static Set<UUID> gainedAShift(PublicationPlan plan, Crews crews) {
		return plan.shifts().stream()
				.filter(shift -> plan.keeps(shift.piqueteId()))
				.flatMap(shift -> crews.on(shift.piqueteId()).stream()
						.map(Holder::memberId)
						.filter(member -> !plan.membersOn(shift).contains(member)))
				.collect(Collectors.toSet());
	}

	private PublicationResponse response(WeekPublication publication) {
		return new PublicationResponse(publication.getId(), publication.getWeek(), publication.getStatus(),
				publication.getStatus() == WeekPublication.Status.BLOCKED ? conflicts(publication) : List.of());
	}

	private List<PublicationConflict> conflicts(WeekPublication publication) {
		PublicationPlan plan = plan(publication);
		return conflicts(plan, assignments.findByPublicationId(publication.getId()),
				crews(piquetes.findAllById(managed(plan))));
	}

	/**
	 * One AvaliacaoPedida through the outbox, in the same transaction. The candidate's other shifts are the others of
	 * this week as sent, and their published shifts outside it, near this shift or in its weeks (RN12); their
	 * unavailabilities are those near this shift.
	 */
	private void queueEvaluation(Assignment assignment, PublicationPlan plan, Set<UUID> managed) {
		Member member = members.findById(assignment.getMemberId()).orElseThrow();
		Instant from = assignment.getStartsAt().minus(NEARBY);
		Instant to = assignment.getEndsAt().plus(NEARBY);
		List<AvaliacaoPedidaFactory.Shift> others = new ArrayList<>();
		plan.shifts().stream()
				.filter(shift -> !shift.piqueteId().equals(assignment.getPiqueteId()))
				.filter(shift -> plan.membersOn(shift).contains(assignment.getMemberId()))
				.forEach(shift -> others.add(
						new AvaliacaoPedidaFactory.Shift(shift.startsAt(), shift.endsAt(), shift.period())));
		assignments.confirmedNear(assignment.getMemberId(), assignment.getStartsAt(), assignment.getEndsAt()).stream()
				.filter(confirmed -> !managed.contains(confirmed.piqueteId()))
				.forEach(confirmed -> others.add(confirmed.shift()));
		List<AvaliacaoPedidaFactory.Period> away = unavailabilities.overlapping(member.getId(), from, to).stream()
				.map(period -> new AvaliacaoPedidaFactory.Period(period.startsAt(), period.endsAt()))
				.toList();
		PlannedShift planned = plan.shifts().stream()
				.filter(shift -> shift.piqueteId().equals(assignment.getPiqueteId()))
				.findFirst()
				.orElseThrow();
		SlotRequirements requirements = planned.slots().stream()
				.filter(slot -> slot.slotId().equals(assignment.getSlotId()))
				.map(slot -> SlotRequirements.of(slot.group(), planned.driverLicenceClass()))
				.findFirst()
				.orElse(SlotRequirements.NONE);
		UUID eventId = UUID.randomUUID();
		outbox.save(new OutboxEvent(eventId, PiqueteService.ROUTING_AVALIACAO_PEDIDA,
				pedidos.payload(eventId, AvaliacaoPedidaFactory.PURPOSE, assignment.getId(), assignment.getSlotId(),
						new AvaliacaoPedidaFactory.Shift(assignment.getStartsAt(), assignment.getEndsAt(),
								planned.period()),
						requirements, member, away, others),
				Instant.now()));
		metrics.requested(AvaliacaoPedidaFactory.PURPOSE);
		if (log.isInfoEnabled()) {
			log.info("AvaliacaoPedida queued eventId={} assignmentId={} traceId={}", eventId, assignment.getId(),
					TraceId.current());
		}
	}

	// The shifts of a week that are changable (that have not yet passed)
	private Map<UUID, Piquete> changeable(IsoWeek week, LocalDate today) {
		return piquetes.findByDutyDateBetweenOrderByDutyDateAsc(week.monday(), week.sunday()).stream()
				.filter(piquete -> !piquete.getDutyDate().isBefore(today))
				.collect(Collectors.toMap(Piquete::getId, Function.identity(), (a, b) -> a, LinkedHashMap::new));
	}

	private static IsoWeek week(PublicationRequest request) {
		if (request == null || request.week() == null) {
			throw new InvalidRequestException(List.of(new InvalidField("week", REQUIRED)));
		}
		try {
			return IsoWeek.parse(request.week());
		} catch (IllegalArgumentException e) {
			throw new InvalidRequestException(List.of(new InvalidField("week", "invalid_week")));
		}
	}

	/**
	 * Each shift as a shift is checked (SCRUM-65), on a day of this week
	 */
	private void check(PublicationRequest request, IsoWeek week, LocalDate today, Map<UUID, Piquete> changeable) {
		if (request.shifts() == null) {
			throw new InvalidRequestException(List.of(new InvalidField(SHIFTS, REQUIRED)));
		}
		Set<UUID> existingMembers = members.findAllById(assignedMemberIds(request)).stream()
				.map(Member::getId)
				.collect(Collectors.toSet());
		List<InvalidField> errors = new ArrayList<>();
		Set<String> keys = new HashSet<>();
		Set<UUID> ids = new HashSet<>();
		for (int i = 0; i < request.shifts().size(); i++) {
			PublishedShift shift = request.shifts().get(i);
			if (shift == null) {
				errors.add(new InvalidField(SHIFTS + "[" + i + "]", REQUIRED));
				continue;
			}
			String prefix = SHIFTS + "[" + i + "].";
			keyError(shift, prefix, keys).ifPresent(errors::add);
			List<InvalidField> shiftErrors = PiqueteService.shiftErrors(shift.asPiqueteRequest(), prefix, today);
			errors.addAll(shiftErrors);
			weekError(shift, prefix, week).ifPresent(errors::add);
			idError(shift, prefix, changeable, ids).ifPresent(errors::add);
			boolean crewValid = shiftErrors.stream().noneMatch(error -> error.field().equals(prefix + "crew"));
			errors.addAll(assignedErrors(shift, prefix, crewValid, existingMembers));
		}
		errors.addAll(seenErrors(request.seen()));
		if (!errors.isEmpty()) {
			throw new InvalidRequestException(errors);
		}
	}

	// Every member sent on any shift, to look them all up at once
	private static Set<UUID> assignedMemberIds(PublicationRequest request) {
		return request.shifts().stream()
				.filter(Objects::nonNull)
				.map(PublishedShift::assigned)
				.filter(Objects::nonNull)
				.flatMap(List::stream)
				.filter(Objects::nonNull)
				.map(AssignedMember::memberId)
				.filter(Objects::nonNull)
				.collect(Collectors.toSet());
	}

	// A key is required and unique in the week
	private static Optional<InvalidField> keyError(PublishedShift shift, String prefix, Set<String> keys) {
		if (shift.key() == null || shift.key().isBlank()) {
			return Optional.of(new InvalidField(prefix + "key", REQUIRED));
		}
		return keys.add(shift.key()) ? Optional.empty() : Optional.of(new InvalidField(prefix + "key", DUPLICATE));
	}

	// The shift's day is in the week being published
	private static Optional<InvalidField> weekError(PublishedShift shift, String prefix, IsoWeek week) {
		LocalDate day = shift.dutyDate();
		if (day != null && (day.isBefore(week.monday()) || day.isAfter(week.sunday()))) {
			return Optional.of(new InvalidField(prefix + "dutyDate", "not_in_week"));
		}
		return Optional.empty();
	}

	// An existing shift is one of this week that can still change, sent once
	private static Optional<InvalidField> idError(PublishedShift shift, String prefix, Map<UUID, Piquete> changeable,
			Set<UUID> ids) {
		if (shift.id() == null) {
			return Optional.empty();
		}
		if (!changeable.containsKey(shift.id())) {
			return Optional.of(new InvalidField(prefix + "id", "unknown_shift"));
		}
		return ids.add(shift.id()) ? Optional.empty() : Optional.of(new InvalidField(prefix + "id", DUPLICATE));
	}

	private static List<InvalidField> assignedErrors(PublishedShift shift, String prefix, boolean crewValid,
			Set<UUID> existingMembers) {
		List<InvalidField> errors = new ArrayList<>();
		if (shift.assigned() == null) {
			return errors;
		}
		Map<SlotGroup, Integer> needed = crewValid ? PiqueteService.crew(shift.asPiqueteRequest()) : Map.of();
		Map<SlotGroup, Integer> onGroup = new HashMap<>();
		Set<UUID> onShift = new HashSet<>();
		for (int j = 0; j < shift.assigned().size(); j++) {
			String field = prefix + "assigned[" + j + "]";
			AssignedMember assigned = shift.assigned().get(j);
			if (assigned == null || assigned.role() == null || assigned.memberId() == null) {
				errors.add(new InvalidField(field, INVALID));
				continue;
			}
			if (!existingMembers.contains(assigned.memberId())) {
				errors.add(new InvalidField(field + ".memberId", "unknown_member"));
			} else if (!onShift.add(assigned.memberId())) {
				errors.add(new InvalidField(field + ".memberId", DUPLICATE));
			}
			int count = onGroup.merge(assigned.group(), 1, Integer::sum);
			if (crewValid && count > needed.getOrDefault(assigned.group(), 0)) {
				errors.add(new InvalidField(field + ".role", "too_many"));
			}
		}
		return errors;
	}

	// Each shift is said once, with a role and a member for each person. A shift that is gone meanwhile is not an error.
	private static List<InvalidField> seenErrors(List<SeenShift> seen) {
		List<InvalidField> errors = new ArrayList<>();
		Set<UUID> ids = new HashSet<>();
		for (int i = 0; seen != null && i < seen.size(); i++) {
			String field = "seen[" + i + "]";
			SeenShift shift = seen.get(i);
			if (shift == null || shift.shiftId() == null) {
				errors.add(new InvalidField(field + ".shiftId", REQUIRED));
			} else if (!ids.add(shift.shiftId())) {
				errors.add(new InvalidField(field + ".shiftId", DUPLICATE));
			} else if (shift.assigned() == null) {
				errors.add(new InvalidField(field + ".assigned", REQUIRED));
			} else if (shift.assigned().stream()
					.anyMatch(each -> each == null || each.role() == null || each.memberId() == null)) {
				errors.add(new InvalidField(field + ".assigned", INVALID));
			}
		}
		return errors;
	}

	/**
	 * The week as it will be applied: a slot for each person of each group. A shift the supervisor did not change is kept
	 * with whoever is on it now.
	 */
	private static PublicationPlan plan(PublicationRequest request, Map<UUID, Piquete> changeable, Crews crews) {
		Map<UUID, List<AssignedMember>> seen = request.seen() == null ? null : request.seen().stream()
				.collect(Collectors.toMap(SeenShift::shiftId, SeenShift::assigned));
		List<PlannedShift> planned = new ArrayList<>();
		Set<UUID> sent = new HashSet<>();
		Map<UUID, Set<UUID>> kept = new HashMap<>();
		for (PublishedShift shift : request.shifts()) {
			Piquete existing = shift.id() == null ? null : changeable.get(shift.id());
			UUID piqueteId = existing == null ? UUID.randomUUID() : existing.getId();
			sent.add(piqueteId);
			List<Holder> now = crews.on(piqueteId);
			boolean unchanged = existing != null && unchanged(shift, existing, crews, seen);
			if (unchanged) {
				kept.put(piqueteId, now.stream().map(Holder::memberId).collect(Collectors.toSet()));
			}
			planned.add(new PlannedShift(shift.key(), piqueteId, existing == null, shift.dutyDate(), shift.period(),
					shift.startsAt().toInstant(), shift.endsAt().toInstant(),
					unchanged ? slotsNow(existing, now) : plannedSlots(shift, existing, now), shift.driverLicenceClass()));
		}
		List<UUID> deleted = changeable.keySet().stream().filter(id -> !sent.contains(id)).toList();
		return new PublicationPlan(planned, deleted, seen, kept);
	}

	/**
	 * Sent as it is now, or as the supervisor saw it before others took it: the same day, times, crew and licence, and
	 * the same people
	 */
	private static boolean unchanged(PublishedShift shift, Piquete existing, Crews crews,
			Map<UUID, List<AssignedMember>> seen) {
		Map<SlotGroup, Integer> crew = new HashMap<>();
		existing.getSlots().forEach(slot -> crew.merge(slot.group(), 1, Integer::sum));
		if (!shift.dutyDate().equals(existing.getDutyDate())
				|| shift.period() != existing.getPeriod()
				|| !shift.startsAt().toInstant().equals(existing.getStartsAt())
				|| !shift.endsAt().toInstant().equals(existing.getEndsAt())
				|| shift.driverLicenceClass() != existing.getDriverLicenceClass()
				|| !crew.equals(PiqueteService.crew(shift.asPiqueteRequest()))) {
			return false;
		}
		Set<OnShift> sent = onShift(shift.assigned() == null ? List.of() : shift.assigned());
		return sent.equals(onShiftNow(crews.on(existing.getId()), Holder::shown))
				|| (seen != null && seen.containsKey(existing.getId()) && sent.equals(onShift(seen.get(existing.getId())))
						&& onlyHandedOver(existing.getId(), sent, crews));
	}

	// Whether these people became those on the shift now only through covers and swaps, or because they can't come
	private static boolean onlyHandedOver(UUID shift, Set<OnShift> before, Crews crews) {
		List<Holder> now = crews.on(shift);
		Set<OnShift> still = onShiftNow(now, holder -> true);
		return now.stream()
				.allMatch(holder -> holder.accepted() || before.contains(new OnShift(holder.group(), holder.memberId())))
				&& before.stream().allMatch(
						each -> still.contains(each) || crews.left().contains(new MemberOnShift(each.memberId(), shift)));
	}

	private static List<PlannedSlot> slotsNow(Piquete existing, List<Holder> now) {
		Map<UUID, UUID> memberBySlot = now.stream().filter(Holder::shown).map(Holder::assignment)
				.collect(Collectors.toMap(Assignment::getSlotId, Assignment::getMemberId));
		return existing.getSlots().stream()
				.map(slot -> new PlannedSlot(slot.getId(), slot.group().role(), memberBySlot.get(slot.getId()),
						slot.group().requiresTas()))
				.toList();
	}

	// A slot for each person of each group: the shift's own slots first, then new ones. A member already on one of them
	// stays on it, as a direct assignment holds only for its slot (SCRUM-86); the others take the rest in the order sent.
	private static List<PlannedSlot> plannedSlots(PublishedShift shift, Piquete existing, List<Holder> now) {
		List<PlannedSlot> slots = new ArrayList<>();
		PiqueteService.crew(shift.asPiqueteRequest()).forEach((group, count) -> {
			List<UUID> onGroup = membersOn(shift, group);
			Map<UUID, UUID> staying = now.stream()
					.filter(holder -> holder.shown() && holder.group().equals(group) && onGroup.contains(holder.memberId()))
					.collect(Collectors.toMap(holder -> holder.assignment().getSlotId(), Holder::memberId));
			Iterator<UUID> others = onGroup.stream().filter(member -> !staying.containsValue(member)).iterator();
			List<UUID> reused = reusedSlots(existing, group, count, staying.keySet());
			for (int i = 0; i < count; i++) {
				UUID slotId = i < reused.size() ? reused.get(i) : UUID.randomUUID();
				UUID member = staying.get(slotId);
				if (member == null && others.hasNext()) {
					member = others.next();
				}
				slots.add(new PlannedSlot(slotId, group.role(), member, group.requiresTas()));
			}
		});
		return slots;
	}

	// The existing shift's slots of that group, as many as are still needed: first those whose member stays
	private static List<UUID> reusedSlots(Piquete existing, SlotGroup group, int count, Set<UUID> staying) {
		if (existing == null) {
			return List.of();
		}
		return existing.getSlots().stream()
				.filter(slot -> slot.group().equals(group))
				.map(Slot::getId)
				.sorted(Comparator.comparing((UUID slot) -> !staying.contains(slot)).thenComparing(Comparator.naturalOrder()))
				.limit(count)
				.toList();
	}

	// The members sent for that group, in the order sent
	private static List<UUID> membersOn(PublishedShift shift, SlotGroup group) {
		if (shift.assigned() == null) {
			return List.of();
		}
		return shift.assigned().stream()
				.filter(assigned -> assigned.group().equals(group))
				.map(AssignedMember::memberId)
				.toList();
	}

	private PublicationPlan plan(WeekPublication publication) {
		return objectMapper.readValue(publication.getPlan(), PublicationPlan.class);
	}

	// The shifts this publication decides about: those it keeps or creates, and those it deletes.
	private static Set<UUID> managed(PublicationPlan plan) {
		Set<UUID> ids = new HashSet<>(plan.deleted());
		plan.shifts().forEach(shift -> ids.add(shift.piqueteId()));
		return ids;
	}
}
