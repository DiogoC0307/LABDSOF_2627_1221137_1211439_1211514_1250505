package pt.isep.escala.escalaapi.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.opentelemetry.api.OpenTelemetry;
import java.net.ConnectException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.amqp.AmqpConnectException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageDeliveryMode;
import org.springframework.amqp.rabbit.connection.ConnectionFactory;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.ObjectProvider;

/** TC-SCRUM-155-02: a row is marked published only when the broker confirms it. */
class OutboxPublisherTest {

	private final OutboxEventRepository outbox = mock(OutboxEventRepository.class);
	private final RabbitTemplate rabbit = mock(RabbitTemplate.class);
	private OutboxPublisher publisher;

	private final OutboxEvent first = event();
	private final OutboxEvent second = event();

	@BeforeEach
	@SuppressWarnings("unchecked")
	void setUp() {
		ObjectProvider<OpenTelemetry> openTelemetry = mock(ObjectProvider.class);
		when(openTelemetry.getIfAvailable(any())).thenReturn(OpenTelemetry.noop());
		ConnectionFactory connectionFactory = mock(ConnectionFactory.class);
		when(connectionFactory.isPublisherConfirms()).thenReturn(true);
		when(rabbit.getConnectionFactory()).thenReturn(connectionFactory);
		publisher = new OutboxPublisher(outbox, rabbit, openTelemetry);
		when(outbox.tryLock(anyString())).thenReturn(true);
		when(outbox.findByPublishedAtIsNullOrderByCreatedAtAsc()).thenReturn(List.of(first, second));
	}

	@Test
	@DisplayName("TC-SCRUM-155-02 confirmed (ack): every row is marked published")
	void ackMarksPublished() {
		brokerAnswers(true);

		publisher.publishPending();

		verify(outbox).save(first);
		verify(outbox).save(second);
	}

	@Test
	@DisplayName("TC-SCRUM-155-02 refused (nack): the row stays unpublished and the rows after it wait")
	void nackLeavesRowUnpublished() {
		brokerAnswers(false);

		publisher.publishPending();

		verify(rabbit, times(1)).send(anyString(), anyString(), any(Message.class), any(CorrelationData.class));
		verify(outbox, never()).save(any());
	}

	@Test
	@DisplayName("TC-SCRUM-155-02 broker unreachable: nothing is marked published and nothing is thrown")
	void sendFailureLeavesRowUnpublished() {
		doThrow(new AmqpConnectException(new ConnectException("refused")))
				.when(rabbit).send(anyString(), anyString(), any(Message.class), any(CorrelationData.class));

		publisher.publishPending();

		verify(outbox, never()).save(any());
	}

	@Test
	@DisplayName("TC-SCRUM-155-02 a refused row is published on the next run once the broker confirms it")
	void nackThenAckPublishesOnNextRun() {
		brokerAnswers(false);
		publisher.publishPending();
		brokerAnswers(true);

		publisher.publishPending();

		verify(outbox).save(first);
		verify(outbox).save(second);
	}

	@Test
	@DisplayName("TC-SCRUM-155-01 the relay sends persistent messages")
	void messagesArePersistent() {
		brokerAnswers(true);

		publisher.publishPending();

		ArgumentCaptor<Message> sent = ArgumentCaptor.forClass(Message.class);
		verify(rabbit, times(2)).send(anyString(), anyString(), sent.capture(), any(CorrelationData.class));
		assertThat(sent.getAllValues()).allSatisfy(m ->
				assertThat(m.getMessageProperties().getDeliveryMode()).isEqualTo(MessageDeliveryMode.PERSISTENT));
	}

	@Test
	@DisplayName("TC-SCRUM-155-02 the relay refuses to start on a connection without publisher confirms")
	void refusesConnectionWithoutConfirms() {
		ConnectionFactory noConfirms = mock(ConnectionFactory.class);
		RabbitTemplate template = mock(RabbitTemplate.class);
		when(template.getConnectionFactory()).thenReturn(noConfirms);

		assertThatThrownBy(() -> new OutboxPublisher(outbox, template, mock(ObjectProvider.class)))
				.isInstanceOf(IllegalStateException.class);
	}

	private void brokerAnswers(boolean ack) {
		doAnswer(invocation -> {
			CorrelationData confirmation = invocation.getArgument(3);
			confirmation.getFuture().complete(new CorrelationData.Confirm(ack, ack ? null : "nack"));
			return null;
		}).when(rabbit).send(eq(OutboxPublisher.EXCHANGE), anyString(), any(Message.class), any(CorrelationData.class));
	}

	private static OutboxEvent event() {
		return new OutboxEvent(UUID.randomUUID(), "avaliacao.pedida", "{}", Instant.now());
	}
}
