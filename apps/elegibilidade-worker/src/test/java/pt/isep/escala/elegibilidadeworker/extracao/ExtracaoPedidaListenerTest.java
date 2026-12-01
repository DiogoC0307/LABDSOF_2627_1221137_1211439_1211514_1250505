package pt.isep.escala.elegibilidadeworker.extracao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import pt.isep.escala.elegibilidadeworker.extracao.ExtractionResult.Outcome;
import pt.isep.escala.elegibilidadeworker.extracao.UnavailabilityProposer.Method;
import pt.isep.escala.elegibilidadeworker.extracao.UnavailabilityProposer.Proposal;
import pt.isep.escala.elegibilidadeworker.outbox.OutboxEventRepository;
import pt.isep.escala.elegibilidadeworker.outbox.ProcessedEventRepository;
import tools.jackson.databind.json.JsonMapper;

/** TC-SCRUM-90-01 and 02: the ExtracaoConcluida log line names the model that answered and the cost it reports. */
class ExtracaoPedidaListenerTest {

	private static final String FREE_TEXT = "TEXTOLIVRE-90 não posso sexta";

	private final UnavailabilityProposer proposer = mock(UnavailabilityProposer.class);
	private final ListAppender<ILoggingEvent> logs = new ListAppender<>();
	private final Logger logger = (Logger) LoggerFactory.getLogger(ExtracaoPedidaListener.class);
	private ExtracaoPedidaListener listener;

	@BeforeEach
	void setUp() {
		ProcessedEventRepository processed = mock(ProcessedEventRepository.class);
		TransactionTemplate transaction = mock(TransactionTemplate.class);
		when(transaction.execute(any())).thenAnswer(call -> call.<TransactionCallback<Boolean>>getArgument(0)
				.doInTransaction(mock(TransactionStatus.class)));
		listener = new ExtracaoPedidaListener(JsonMapper.builder().build(), proposer, processed,
				mock(OutboxEventRepository.class), transaction);
		logs.start();
		logger.addAppender(logs);
	}

	@AfterEach
	void tearDown() {
		logger.detachAppender(logs);
	}

	@Test
	@DisplayName("TC-SCRUM-90-01 a model answer logs the model that answered and its cost, never the free text")
	void modelAnswerLogsModelAndCost() {
		when(proposer.propose(anyString(), any(LocalDate.class))).thenReturn(new Proposal(List.of(), Method.MODEL,
				"claude-haiku-x", 1830L, Outcome.OK, null, 0.0012));

		listener.onPedido(pedido());

		assertThat(written()).contains("method=MODEL").contains("model=claude-haiku-x costUsd=0.0012")
				.doesNotContain("TEXTOLIVRE");
	}

	@Test
	@DisplayName("TC-SCRUM-90-02 FALLBACK logs model and costUsd as null, like the other fields it has no value for")
	void fallbackLogsNull() {
		when(proposer.propose(anyString(), any(LocalDate.class)))
				.thenReturn(Proposal.fallback(null, null, "AI_OFF"));

		listener.onPedido(pedido());

		assertThat(written()).contains("method=FALLBACK").contains("latencyMs=null model=null costUsd=null")
				.doesNotContain("TEXTOLIVRE");
	}

	private String written() {
		return logs.list.stream().map(ILoggingEvent::getFormattedMessage)
				.filter(line -> line.startsWith("ExtracaoConcluida written")).findFirst().orElseThrow();
	}

	private static Message pedido() {
		String body = ExtracaoPedidaIT.pedido(UUID.randomUUID(), UUID.randomUUID(), "trace-90", FREE_TEXT);
		return new Message(body.getBytes(StandardCharsets.UTF_8), new MessageProperties());
	}
}
