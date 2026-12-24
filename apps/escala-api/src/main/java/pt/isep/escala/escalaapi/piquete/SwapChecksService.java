package pt.isep.escala.escalaapi.piquete;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.metrics.EvaluationMetrics;
import pt.isep.escala.escalaapi.outbox.OutboxEvent;
import pt.isep.escala.escalaapi.outbox.OutboxEventRepository;
import pt.isep.escala.escalaapi.unavailability.UnavailabilityPeriods;

/** Asks the worker whether each person may take the other's published shift (SCRUM-79). */
@Service
class SwapChecksService implements SwapChecks {

	static final String PURPOSE_SWAP = "SWAP";

	private static final Duration NEARBY = Duration.ofDays(1);

	private final SwapCheckRepository checks;
	private final AssignmentRepository assignments;
	private final SlotRepository slots;
	private final OutboxEventRepository outbox;
	private final AvaliacaoPedidaFactory pedidos;
	private final UnavailabilityPeriods unavailabilities;
	private final EvaluationMetrics metrics;
	private final Clock clock;
	private final SwapRequestService swaps;

	@SuppressWarnings("java:S107") // The checks, the shifts, the broker and the swaps
	SwapChecksService(SwapCheckRepository checks, AssignmentRepository assignments, SlotRepository slots,
			OutboxEventRepository outbox, AvaliacaoPedidaFactory pedidos, UnavailabilityPeriods unavailabilities,
			EvaluationMetrics metrics, Clock clock, @Lazy SwapRequestService swaps) {
		this.checks = checks;
		this.assignments = assignments;
		this.slots = slots;
		this.outbox = outbox;
		this.pedidos = pedidos;
		this.unavailabilities = unavailabilities;
		this.metrics = metrics;
		this.clock = clock;
		this.swaps = swaps;
	}

	@Override
	@Transactional
	public void request(SwapRequest request, Assignment requesterShift, Assignment colleagueShift) {
		Map<UUID, Side> sides = sides(request, requesterShift, colleagueShift);
		List<SwapCheck> asked = checks.findBySwapRequestId(request.getId());
		// Asked with older facts: a late answer finds no check, and is not used
		checks.deleteAll(asked.stream().filter(check -> !sides.containsKey(check.getId())).toList());
		asked.forEach(check -> sides.remove(check.getId()));
		sides.forEach((checkId, side) -> {
			checks.save(new SwapCheck(checkId, request.getId(), side.member().getId(), side.taking().getSlotId()));
			queue(checkId, side);
		});
	}

	@Override
	@Transactional
	public void retryFailed(SwapRequest request, Assignment requesterShift, Assignment colleagueShift) {
		List<SwapCheck> failed = checks.findBySwapRequestId(request.getId()).stream().filter(SwapCheck::isFailed).toList();
		if (failed.isEmpty()) {
			return;
		}
		Map<UUID, Side> sides = sides(request, requesterShift, colleagueShift);
		failed.stream().filter(check -> sides.containsKey(check.getId())).forEach(check -> {
			check.askedAgain();
			queue(check.getId(), sides.get(check.getId()));
		});
	}

	@Override
	@Transactional
	public boolean onEvaluated(UUID checkId, String result, List<String> violatedRules, String engineVersion,
			Instant occurredAt, UUID eventId) {
		return checks.findById(checkId).map(check -> {
			swaps.hold(check.getSwapRequestId());
			boolean applied = "FAILED".equals(result)
					? check.failed(occurredAt)
					: check.evaluated(result, violatedRules, engineVersion, occurredAt, eventId);
			if (applied) {
				swaps.applyWhenEligible(check.getSwapRequestId());
			}
			return true;
		}).orElse(false);
	}

	/** One member, the shift they would take, and the facts the worker needs to check it. */
	private record Side(Member member, Assignment taking, ShiftPeriod period, SlotRequirements requirements,
			List<AvaliacaoPedidaFactory.Period> away, List<AvaliacaoPedidaFactory.Shift> others) {
	}

	// The colleague takes the requester's shift, and the requester takes the colleague's
	private Map<UUID, Side> sides(SwapRequest request, Assignment requesterShift, Assignment colleagueShift) {
		Map<UUID, Side> sides = new LinkedHashMap<>();
		for (Side side : List.of(side(request.getColleagueId(), requesterShift, colleagueShift),
				side(request.getRequesterId(), colleagueShift, requesterShift))) {
			sides.put(checkId(request, side), side);
		}
		return sides;
	}

	private Side side(UUID memberId, Assignment taking, Assignment leaving) {
		Instant from = taking.getStartsAt().minus(NEARBY);
		Instant to = taking.getEndsAt().plus(NEARBY);
		List<AvaliacaoPedidaFactory.Period> away = unavailabilities.overlapping(memberId, from, to).stream()
				.map(period -> new AvaliacaoPedidaFactory.Period(period.startsAt(), period.endsAt()))
				.toList();
		List<AvaliacaoPedidaFactory.Shift> others = assignments
				.confirmedNear(memberId, taking.getStartsAt(), taking.getEndsAt()).stream()
				.filter(other -> !other.assignmentId().equals(leaving.getId()))
				.map(ConfirmedShift::shift)
				.toList();
		// Taking a slot that requires TAS or a licence class asks it of the member too
		Optional<Slot> slot = slots.findById(taking.getSlotId());
		SlotRequirements requirements = slot.map(Slot::requirements).orElse(SlotRequirements.NONE);
		ShiftPeriod period = slot.map(Slot::getPiquete).map(Piquete::getPeriod).orElse(null);
		return new Side(swaps.member(memberId), taking, period, requirements, away, others);
	}

	// Made from the facts sent, so the same facts give the same check and any change to them gives another one
	private UUID checkId(SwapRequest request, Side side) {
		String facts = pedidos.facts(payload(request.getId(), request.getId(), side));
		return UUID.nameUUIDFromBytes((request.getId() + facts).getBytes(StandardCharsets.UTF_8));
	}

	private void queue(UUID checkId, Side side) {
		UUID eventId = UUID.randomUUID();
		outbox.save(new OutboxEvent(eventId, PiqueteService.ROUTING_AVALIACAO_PEDIDA, payload(eventId, checkId, side),
				clock.instant()));
		metrics.requested(PURPOSE_SWAP);
	}

	private String payload(UUID eventId, UUID checkId, Side side) {
		return pedidos.payload(eventId, PURPOSE_SWAP, checkId, side.taking().getSlotId(),
				new AvaliacaoPedidaFactory.Shift(side.taking().getStartsAt(), side.taking().getEndsAt(), side.period()),
				side.requirements(), side.member(), side.away(), side.others());
	}
}
