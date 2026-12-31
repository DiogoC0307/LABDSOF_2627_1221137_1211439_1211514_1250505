package pt.isep.escala.escalaapi.piquete;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import pt.isep.escala.escalaapi.messaging.EventFields;
import pt.isep.escala.escalaapi.messaging.MalformedEventException;
import pt.isep.escala.escalaapi.metrics.EvaluationMetrics;
import pt.isep.escala.escalaapi.outbox.ProcessedEvent;
import pt.isep.escala.escalaapi.outbox.ProcessedEventRepository;

@Component
class AvaliacaoConcluidaListener {

	static final String QUEUE = "api.avaliacao-concluida";

	private static final Logger log = LoggerFactory.getLogger(AvaliacaoConcluidaListener.class);

	private final ObjectMapper objectMapper;
	private final ProcessedEventRepository processed;
	private final SlotRepository slots;
	private final EvaluationMetrics metrics;
	private final CandidateCheckService candidateChecks;
	private final WeekPublicationService publications;
	private final CoverRequestService covers;
	private final SwapChecks swapChecks;
	private final DirectCheckService directChecks;

	@SuppressWarnings("java:S107") // Whoever may have asked for the check, the events and the metrics
	AvaliacaoConcluidaListener(
			ObjectMapper objectMapper, ProcessedEventRepository processed, SlotRepository slots,
			EvaluationMetrics metrics, CandidateCheckService candidateChecks, WeekPublicationService publications,
			CoverRequestService covers, SwapChecks swapChecks, DirectCheckService directChecks) {
		this.metrics = metrics;
		this.candidateChecks = candidateChecks;
		this.publications = publications;
		this.covers = covers;
		this.swapChecks = swapChecks;
		this.directChecks = directChecks;
		this.objectMapper = objectMapper;
		this.processed = processed;
		this.slots = slots;
	}

	@RabbitListener(queues = QUEUE)
	@Transactional
	void onConcluida(Message message) {
		JsonNode body = EventFields.body(objectMapper, message);
		String traceId = body.path("traceId").asText();
		MDC.put("trace_id", traceId);
		try {
			UUID eventId = EventFields.uuid(body, "eventId");
			if (processed.existsById(eventId)) {
				log.info("AvaliacaoConcluida duplicate ignored eventId={} traceId={}", eventId, traceId);
				return;
			}
			UUID assignmentId = EventFields.uuid(body, "assignmentId");
			String result = body.path("result").asText();
			Instant occurredAt = Instant.parse(body.path("occurredAt").asText());
			List<String> rules = codes(body.path("violatedRules"));
			List<String> overridable = codes(body.path("overridableRules"));
			String engineVersion = engineVersion(body);
			// A swap check is not a slot. An answer older than the one stored is ignored (SCRUM-79).
			boolean applied = swapChecks.onEvaluated(assignmentId, result, rules, engineVersion, occurredAt, eventId)
					|| slots.findByAssignmentId(assignmentId).map(slot -> {
						boolean changed = switch (result) {
							case "ELIGIBLE" -> slot.markEligible();
							case "FAILED" -> slot.markEvaluationFailed();
							default -> false;
						};
						if (changed) {
							slots.save(slot);
						}
						return changed;
					}).orElseGet(() -> answered(assignmentId, result, rules, overridable, engineVersion, occurredAt, eventId));
			processed.save(new ProcessedEvent(eventId, Instant.now()));
			metrics.completed(requestEventId(body), result, applied, Instant.now());
			log.info("AvaliacaoConcluida applied assignmentId={} result={} traceId={}", assignmentId, result, traceId);
		} finally {
			MDC.remove("trace_id");
		}
	}

	// The answer for a candidate check, else for an assignment of a week being published, else for a cover offer, else for
	// a member who may be assigned directly
	private boolean answered(UUID assignmentId, String result, List<String> violatedRules, List<String> overridableRules,
			String engineVersion, Instant occurredAt, UUID eventId) {
		return candidateChecks.onEvaluated(assignmentId, result, violatedRules, engineVersion)
				|| publications.onEvaluated(assignmentId, result, violatedRules, overridableRules, engineVersion, occurredAt,
						eventId)
				|| covers.onEvaluated(assignmentId, result, violatedRules, engineVersion)
				|| directChecks.onEvaluated(assignmentId, result, violatedRules, overridableRules, engineVersion);
	}

	/** Nothing is stored nor confirmed from an answer that does not say which rules gave it (SCRUM-80, RNF04). */
	private static String engineVersion(JsonNode body) {
		JsonNode version = body.path("engineVersion");
		if (!version.isString() || version.asString().isBlank()) {
			throw new MalformedEventException("engineVersion is missing");
		}
		return version.asString();
	}

	// A list of rule codes; empty when the answer does not have it
	private static List<String> codes(JsonNode rules) {
		List<String> codes = new ArrayList<>();
		rules.forEach(code -> {
			if (code.isString()) {
				codes.add(code.asString());
			}
		});
		return codes;
	}

	/** The AvaliacaoPedida this answers, for SLI 1; a missing or broken one only means no latency is recorded. */
	private static UUID requestEventId(JsonNode body) {
		try {
			return UUID.fromString(body.path("requestEventId").asString(""));
		} catch (IllegalArgumentException e) {
			return null;
		}
	}
}
