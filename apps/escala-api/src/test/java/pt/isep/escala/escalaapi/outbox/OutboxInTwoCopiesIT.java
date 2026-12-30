package pt.isep.escala.escalaapi.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.opentelemetry.api.OpenTelemetry;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.connection.ConnectionFactory;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;

/**
 * SCRUM-215 AC2: two copies of the relay on one outbox. The relay of the application is replaced by a mock, so only the
 * two made here run, each with a broker that confirms everything and waits when the test says so.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@Testcontainers
class OutboxInTwoCopiesIT {

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@MockitoBean
	OutboxPublisher replaced;

	@Autowired
	OutboxEventRepository outbox;

	@Autowired
	PlatformTransactionManager transactions;

	@Autowired
	JdbcTemplate jdbc;

	private List<String> written;

	@BeforeEach
	void threeEvents() {
		outbox.deleteAll();
		Instant now = Instant.now();
		List<OutboxEvent> events = List.of(event(now), event(now.plusMillis(1)), event(now.plusMillis(2)));
		outbox.saveAll(events);
		written = events.stream().map(each -> each.getId().toString()).toList();
	}

	@Test
	@DisplayName("TC-SCRUM-215-02 while one copy is sending, the other sends nothing: each event is sent once, in order")
	void eachEventIsSentOnce() throws Exception {
		Copy first = new Copy(2);
		Copy second = new Copy(0);

		CompletableFuture<Void> sending = CompletableFuture.runAsync(first::run);
		assertThat(first.stopped.await(10, TimeUnit.SECONDS)).isTrue();
		second.run();
		first.goOn.countDown();
		sending.get(10, TimeUnit.SECONDS);

		assertThat(second.sent).isEmpty();
		assertThat(first.sent).containsExactlyElementsOf(written);
		assertThat(outbox.findByPublishedAtIsNullOrderByCreatedAtAsc()).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-215-03 a copy that stops halfway leaves nothing behind: the other sends every event still in the outbox")
	void nothingIsLeftBehind() throws Exception {
		Copy first = new Copy(2);
		Copy second = new Copy(0);

		CompletableFuture<Void> sending = CompletableFuture.runAsync(first::run);
		assertThat(first.stopped.await(10, TimeUnit.SECONDS)).isTrue();
		// What PostgreSQL sees when the copy is killed: its connection is gone. Up to 10 s for that, or the lock is still taken
		assertThat(jdbc.queryForObject("SELECT pg_terminate_backend(?, 10000)", Boolean.class, first.backend.get())).isTrue();
		second.run();
		first.goOn.countDown();

		assertThatThrownBy(() -> sending.get(10, TimeUnit.SECONDS)).as("the copy that was killed").isNotNull();
		// The event the first copy had already sent goes out again with the same ID, which the consumer ignores (ADR 0009)
		assertThat(second.sent).containsExactlyElementsOf(written);
		assertThat(outbox.findByPublishedAtIsNullOrderByCreatedAtAsc()).isEmpty();
	}

	private static OutboxEvent event(Instant createdAt) {
		return new OutboxEvent(UUID.randomUUID(), "avaliacao.pedida", "{}", createdAt);
	}

	/** A copy of the relay in transactions of its own, which waits when it sends its {@code stopAt}-th event (0: never). */
	private final class Copy {

		final List<String> sent = new CopyOnWriteArrayList<>();
		final CountDownLatch stopped = new CountDownLatch(1);
		final CountDownLatch goOn = new CountDownLatch(1);
		final AtomicInteger backend = new AtomicInteger();
		private final OutboxPublisher relay;

		@SuppressWarnings("unchecked")
		Copy(int stopAt) {
			ObjectProvider<OpenTelemetry> openTelemetry = mock(ObjectProvider.class);
			when(openTelemetry.getIfAvailable(any())).thenReturn(OpenTelemetry.noop());
			ConnectionFactory confirms = mock(ConnectionFactory.class);
			when(confirms.isPublisherConfirms()).thenReturn(true);
			RabbitTemplate broker = mock(RabbitTemplate.class);
			when(broker.getConnectionFactory()).thenReturn(confirms);
			doAnswer(invocation -> {
				CorrelationData confirmation = invocation.getArgument(3);
				sent.add(confirmation.getId());
				if (sent.size() == stopAt) {
					stopped.countDown();
					goOn.await(20, TimeUnit.SECONDS);
				}
				confirmation.getFuture().complete(new CorrelationData.Confirm(true, null));
				return null;
			}).when(broker).send(anyString(), anyString(), any(Message.class), any(CorrelationData.class));
			relay = new OutboxPublisher(outbox, broker, openTelemetry);
		}

		void run() {
			new TransactionTemplate(transactions).executeWithoutResult(status -> {
				backend.set(jdbc.queryForObject("SELECT pg_backend_pid()", Integer.class));
				relay.publishPending();
			});
		}
	}
}
