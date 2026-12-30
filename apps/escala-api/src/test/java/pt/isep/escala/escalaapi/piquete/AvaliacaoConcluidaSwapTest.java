package pt.isep.escala.escalaapi.piquete;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import pt.isep.escala.escalaapi.metrics.EvaluationMetrics;
import pt.isep.escala.escalaapi.outbox.ProcessedEventRepository;
import tools.jackson.databind.ObjectMapper;

/** An AvaliacaoConcluida for a swap is not applied to the slot, and an older one is passed through with its time. */
@ExtendWith(MockitoExtension.class)
class AvaliacaoConcluidaSwapTest {

	private static final Instant OCCURRED = Instant.parse("2026-12-01T09:00:00Z");

	@Mock
	ProcessedEventRepository processed;

	@Mock
	SlotRepository slots;

	@Mock
	EvaluationMetrics metrics;

	@Mock
	CandidateCheckService candidates;

	@Mock
	WeekPublicationService publications;

	@Mock
	CoverRequestService covers;

	@Mock
	SwapChecks swapChecks;

	@Mock
	DirectCheckService directChecks;

	private AvaliacaoConcluidaListener listener;

	@BeforeEach
	void setUp() {
		listener = new AvaliacaoConcluidaListener(new ObjectMapper(), processed, slots, metrics, candidates, publications,
				covers, swapChecks, directChecks);
	}

	@Test
	void aSwapAnswerDoesNotChangeTheSlot() {
		UUID eventId = UUID.randomUUID();
		UUID checkId = UUID.randomUUID();
		when(processed.existsById(eventId)).thenReturn(false);
		when(swapChecks.onEvaluated(eq(checkId), eq("ELIGIBLE"), any(), eq("REGRAS_V1"), eq(OCCURRED), eq(eventId)))
				.thenReturn(true);

		listener.onConcluida(message(eventId, checkId, "ELIGIBLE"));

		verify(slots, never()).findByAssignmentId(any());
		verify(processed).save(any());
	}

	@Test
	void anAssignmentAnswerKeepsTheEventTime() {
		UUID eventId = UUID.randomUUID();
		UUID assignmentId = UUID.randomUUID();
		when(processed.existsById(eventId)).thenReturn(false);
		when(swapChecks.onEvaluated(any(), any(), any(), any(), any(), any())).thenReturn(false);
		when(slots.findByAssignmentId(assignmentId)).thenReturn(Optional.empty());
		when(candidates.onEvaluated(any(), any(), any(), any())).thenReturn(false);
		when(publications.onEvaluated(eq(assignmentId), eq("INELIGIBLE"), any(), any(), eq("REGRAS_V1"), eq(OCCURRED),
				eq(eventId)))
				.thenReturn(false);
		when(covers.onEvaluated(any(), any(), any(), any())).thenReturn(false);

		listener.onConcluida(message(eventId, assignmentId, "INELIGIBLE"));

		verify(publications).onEvaluated(eq(assignmentId), eq("INELIGIBLE"), eq(List.of("RN01")), eq(List.of()), eq("REGRAS_V1"),
				eq(OCCURRED), eq(eventId));
		// Nobody else asked for it: a member who may be assigned directly
		verify(directChecks).onEvaluated(assignmentId, "INELIGIBLE", List.of("RN01"), List.of(), "REGRAS_V1");
	}

	private static Message message(UUID eventId, UUID assignmentId, String result) {
		String json = """
				{"eventId":"%s","traceId":"trace","assignmentId":"%s","result":"%s",
				 "occurredAt":"%s","engineVersion":"REGRAS_V1","violatedRules":["RN01"],
				 "requestEventId":"%s"}
				""".formatted(eventId, assignmentId, result, OCCURRED, UUID.randomUUID());
		return new Message(json.getBytes(StandardCharsets.UTF_8), new MessageProperties());
	}
}
