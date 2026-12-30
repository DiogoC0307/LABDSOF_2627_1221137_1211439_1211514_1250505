package pt.isep.escala.escalaapi.piquete;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.member.Member;
import pt.isep.escala.escalaapi.member.MemberRepository;
import pt.isep.escala.escalaapi.metrics.EvaluationMetrics;
import pt.isep.escala.escalaapi.outbox.OutboxEvent;
import pt.isep.escala.escalaapi.outbox.OutboxEventRepository;

/**
 * Who a supervisor could assign directly to a slot nobody covered (SCRUM-86, ADR 0023). Every member with its function is
 * checked again by the eligibility rules, as the check they had for the cover may be out of date. A check is kept while
 * the member's facts are those it was asked with, so two supervisors with the dialog open share it.
 */
@Service
class DirectCheckService {

	private static final Logger log = LoggerFactory.getLogger(DirectCheckService.class);

	private final CoverRequestRepository requests;
	private final DirectCheckRepository checks;
	private final CoverRequestService covers;
	private final SlotRepository slots;
	private final MemberRepository members;
	private final AvaliacaoPedidaFactory pedidos;
	private final OutboxEventRepository outbox;
	private final EvaluationMetrics metrics;
	private final Clock clock;

	@SuppressWarnings("java:S107") // The request, its slot and members, the checks and the broker
	DirectCheckService(CoverRequestRepository requests, DirectCheckRepository checks, CoverRequestService covers,
			SlotRepository slots, MemberRepository members, AvaliacaoPedidaFactory pedidos, OutboxEventRepository outbox,
			EvaluationMetrics metrics, Clock clock) {
		this.requests = requests;
		this.checks = checks;
		this.covers = covers;
		this.slots = slots;
		this.members = members;
		this.pedidos = pedidos;
		this.outbox = outbox;
		this.metrics = metrics;
		this.clock = clock;
	}

	/** Checks every member who could take the slot. Those still checked with the facts of now are not asked again. */
	@Transactional
	DirectChecksResponse start(UUID supervisorId, UUID coverRequestId) {
		requests.hold(coverRequestId);
		CoverRequest request = requests.findById(coverRequestId).orElseThrow(CoverAcceptService.NotAsked::new);
		refuseUnlessAlerted(request);
		ask(request);
		return response(supervisorId, coverRequestId);
	}

	/** The checks asked, for the supervisor who reads them: they are never offered themself. */
	@Transactional(readOnly = true)
	DirectChecksResponse get(UUID supervisorId, UUID coverRequestId) {
		if (!requests.existsById(coverRequestId)) {
			throw new CoverAcceptService.NotAsked();
		}
		return response(supervisorId, coverRequestId);
	}

	/** The worker's answer. False when the assignmentId is not a direct check, or it was already answered. */
	@Transactional
	boolean onEvaluated(UUID checkId, String result, List<String> violatedRules, List<String> overridableRules,
			String engineVersion) {
		return checks.findById(checkId).map(check -> "FAILED".equals(result)
				? check.failed(clock.instant())
				: check.evaluated(result, violatedRules, overridableRules, engineVersion, clock.instant())).orElse(false);
	}

	/** Only while the request is open, after the supervisor was alerted that nobody took it (409). */
	void refuseUnlessAlerted(CoverRequest request) {
		CoverAcceptService.refuseUnlessOpen(request.getStatus(), request.getStartsAt(), clock.instant());
		if (request.getEscalation() == null) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.NOT_ALERTED, null);
		}
	}

	/**
	 * The member's check, when it is the one the supervisor saw and was made with the facts of now. Otherwise whoever
	 * changed is checked again, and the assignment is refused (409). The caller holds the request, and keeps what this
	 * asked although it is refused.
	 */
	DirectCheck current(CoverRequest request, UUID memberId, UUID checkId) {
		if (!ask(request).contains(checkId)) {
			throw new CoverAcceptService.Refused(CoverAcceptService.Refusal.CHECK_OUTDATED, null);
		}
		return checks.findById(checkId).filter(check -> check.getMemberId().equals(memberId)).orElseThrow(
				() -> new CoverAcceptService.Refused(CoverAcceptService.Refusal.CHECK_OUTDATED, null));
	}

	// The checks of now, by id. Those asked with older facts are dropped, so a late answer finds none.
	private Set<UUID> ask(CoverRequest request) {
		Slot slot = slots.findById(request.getSlotId()).orElseThrow();
		Map<UUID, Member> wanted = new LinkedHashMap<>();
		covers.candidates(request).forEach(member -> wanted.put(checkId(request, slot, member), member));
		Map<UUID, DirectCheck> asked = checks.findByCoverRequestId(request.getId()).stream()
				.collect(Collectors.toMap(DirectCheck::getId, Function.identity()));
		checks.deleteAll(asked.values().stream().filter(check -> !wanted.containsKey(check.getId())).toList());
		checks.flush(); // One check for each member on a request
		wanted.forEach((checkId, member) -> {
			DirectCheck check = asked.get(checkId);
			if (check == null) {
				checks.save(new DirectCheck(checkId, request.getId(), member.getId(), clock.instant()));
			} else if (check.getResult() == DirectCheck.Result.NOT_CHECKED) {
				check.askedAgain();
			} else {
				return;
			}
			queue(checkId, request, slot, member);
		});
		return wanted.keySet();
	}

	private void queue(UUID checkId, CoverRequest request, Slot slot, Member member) {
		UUID eventId = UUID.randomUUID();
		outbox.save(new OutboxEvent(eventId, PiqueteService.ROUTING_AVALIACAO_PEDIDA,
				pedido(eventId, checkId, request, slot, member), clock.instant()));
		metrics.requested(AvaliacaoPedidaFactory.PURPOSE_CANDIDATE);
		log.info("direct check asked coverRequestId={} checkId={}", request.getId(), checkId);
	}

	// Made from the facts sent, as for a swap (SCRUM-187)
	private UUID checkId(CoverRequest request, Slot slot, Member member) {
		String facts = pedidos.facts(pedido(request.getId(), request.getId(), request, slot, member));
		return UUID.nameUUIDFromBytes((request.getId() + facts).getBytes(StandardCharsets.UTF_8));
	}

	private String pedido(UUID eventId, UUID checkId, CoverRequest request, Slot slot, Member member) {
		return covers.pedido(eventId, AvaliacaoPedidaFactory.PURPOSE_CANDIDATE, checkId, request, slot, member,
				covers.othersNear(request, member.getId()));
	}

	private DirectChecksResponse response(UUID supervisorId, UUID coverRequestId) {
		List<DirectCheck> found = checks.findByCoverRequestId(coverRequestId).stream()
				.filter(check -> !check.getMemberId().equals(supervisorId))
				.toList();
		Map<UUID, String> names = members.findAllById(found.stream().map(DirectCheck::getMemberId).toList()).stream()
				.collect(Collectors.toMap(Member::getId, Member::getFullName));
		boolean checking = found.stream().anyMatch(check -> check.getResult() == DirectCheck.Result.PENDING);
		return new DirectChecksResponse(
				checking ? CandidateCheckResponse.Status.CHECKING : CandidateCheckResponse.Status.DONE,
				found.stream()
						.map(check -> new DirectCandidate(check.getMemberId(), names.get(check.getMemberId()), check.getId(),
								check.getResult(), check.getViolatedRules()))
						.sorted(Comparator.comparing(DirectCandidate::memberName))
						.toList());
	}
}
