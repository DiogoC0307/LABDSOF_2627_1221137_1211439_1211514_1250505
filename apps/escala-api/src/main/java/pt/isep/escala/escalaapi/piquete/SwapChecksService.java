package pt.isep.escala.escalaapi.piquete;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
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
		if (checks.existsBySwapRequestId(request.getId())) {
			return;
		}
		// The colleague takes the requester's shift, and the requester takes the colleague's.
		queue(request, request.getColleagueId(), requesterShift, colleagueShift);
		queue(request, request.getRequesterId(), colleagueShift, requesterShift);
	}

	@Override
	@Transactional
	public boolean onEvaluated(UUID checkId, String result, List<String> violatedRules, String engineVersion,
			Instant occurredAt, UUID eventId) {
		return checks.findById(checkId).map(check -> {
			boolean applied = "FAILED".equals(result)
					? check.failed(occurredAt)
					: check.evaluated(result, violatedRules, engineVersion, occurredAt, eventId);
			if (applied) {
				swaps.applyWhenEligible(check.getSwapRequestId());
			}
			return true;
		}).orElse(false);
	}

	private void queue(SwapRequest request, UUID memberId, Assignment taking, Assignment leaving) {
		Member member = swaps.member(memberId);
		SwapCheck check = checks.save(new SwapCheck(UUID.randomUUID(), request.getId(), memberId, taking.getSlotId()));
		Instant from = taking.getStartsAt().minus(NEARBY);
		Instant to = taking.getEndsAt().plus(NEARBY);
		List<AvaliacaoPedidaFactory.Period> away = unavailabilities.overlapping(memberId, from, to).stream()
				.map(period -> new AvaliacaoPedidaFactory.Period(period.startsAt(), period.endsAt()))
				.toList();
		List<AvaliacaoPedidaFactory.Period> others = assignments
				.findByMemberIdAndStatusAndStartsAtBeforeAndEndsAtAfter(memberId, Assignment.Status.CONFIRMED,
						OtherShiftsWindow.to(taking.getEndsAt()), OtherShiftsWindow.from(taking.getStartsAt()))
				.stream()
				.filter(other -> !other.getId().equals(leaving.getId()))
				.map(other -> new AvaliacaoPedidaFactory.Period(other.getStartsAt(), other.getEndsAt()))
				.toList();
		// Taking a slot that requires TAS or a licence class asks it of the member too
		SlotRequirements requirements = slots.findById(taking.getSlotId())
				.map(Slot::requirements)
				.orElse(SlotRequirements.NONE);
		UUID eventId = UUID.randomUUID();
		outbox.save(new OutboxEvent(eventId, PiqueteService.ROUTING_AVALIACAO_PEDIDA,
				pedidos.payload(eventId, PURPOSE_SWAP, check.getId(), taking.getSlotId(), taking.getStartsAt(),
						taking.getEndsAt(), requirements, member, away, others),
				clock.instant()));
		metrics.requested(PURPOSE_SWAP);
	}
}
