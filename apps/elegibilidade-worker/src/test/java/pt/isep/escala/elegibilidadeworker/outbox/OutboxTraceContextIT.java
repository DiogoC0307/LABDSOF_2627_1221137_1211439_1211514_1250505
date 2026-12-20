package pt.isep.escala.elegibilidadeworker.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.SpanContext;
import io.opentelemetry.api.trace.Tracer;
import io.opentelemetry.api.trace.propagation.W3CTraceContextPropagator;
import io.opentelemetry.context.Scope;
import io.opentelemetry.context.propagation.ContextPropagators;
import io.opentelemetry.sdk.OpenTelemetrySdk;
import io.opentelemetry.sdk.testing.exporter.InMemorySpanExporter;
import io.opentelemetry.sdk.trace.SdkTracerProvider;
import io.opentelemetry.sdk.trace.data.SpanData;
import io.opentelemetry.sdk.trace.export.SimpleSpanProcessor;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.AnonymousQueue;
import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;

/**
 * SCRUM-93 for elegibilidade-worker: one trace across its outbox. A span stands for the consumed AvaliacaoPedida (the
 * Java agent makes it in production); the relay must publish AvaliacaoConcluida in that trace. Spans are recorded by an
 * in-memory OpenTelemetry SDK. TC-SCRUM-93-04 (no stored context) is in escala-api's OutboxTraceContextIT.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@Testcontainers
class OutboxTraceContextIT {

	private static final String ROUTING_KEY = "test.scrum-93";

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	static final InMemorySpanExporter spans = InMemorySpanExporter.create();

	@TestConfiguration
	static class Tracing {
		@Bean
		OpenTelemetry openTelemetry() {
			return OpenTelemetrySdk.builder()
					.setTracerProvider(SdkTracerProvider.builder().addSpanProcessor(SimpleSpanProcessor.create(spans)).build())
					.setPropagators(ContextPropagators.create(W3CTraceContextPropagator.getInstance()))
					.build();
		}
	}

	@Autowired
	OpenTelemetry openTelemetry;

	@Autowired
	OutboxEventRepository outbox;

	@Autowired
	RabbitTemplate rabbitTemplate;

	@Autowired
	RabbitAdmin rabbitAdmin;

	@Autowired
	JdbcTemplate jdbc;

	private Queue queue;

	@BeforeEach
	void bindQueue() {
		queue = new AnonymousQueue();
		rabbitAdmin.declareQueue(queue);
		Binding binding = BindingBuilder.bind(queue).to(new TopicExchange(OutboxPublisher.EXCHANGE)).with(ROUTING_KEY);
		rabbitAdmin.declareBinding(binding);
		spans.reset();
	}

	@Test
	@DisplayName("TC-SCRUM-93-01 worker: the row written while handling a message stores its traceparent; outside a span none")
	void storesTraceparent() {
		Tracer tracer = openTelemetry.getTracer("test");
		Span request = tracer.spanBuilder("avaliacao.pedida process").startSpan();
		UUID inRequest = UUID.randomUUID();
		try (Scope ignored = request.makeCurrent()) {
			outbox.save(new OutboxEvent(inRequest, "unbound.scrum-93", "{}", Instant.now()));
		} finally {
			request.end();
		}
		UUID outside = UUID.randomUUID();
		outbox.save(new OutboxEvent(outside, "unbound.scrum-93", "{}", Instant.now()));

		SpanContext context = request.getSpanContext();
		assertThat(storedTraceparent(inRequest)).startsWith("00-" + context.getTraceId() + "-" + context.getSpanId() + "-");
		assertThat(storedTraceparent(outside)).isNull();
	}

	@Test
	@DisplayName("TC-SCRUM-93-02 worker: the publish span's parent is the stored context and the message carries the same trace")
	void publishesInTheConsumedMessageTrace() {
		Tracer tracer = openTelemetry.getTracer("test");
		Span request = tracer.spanBuilder("avaliacao.pedida process").startSpan();
		UUID eventId = UUID.randomUUID();
		try (Scope ignored = request.makeCurrent()) {
			outbox.save(new OutboxEvent(eventId, ROUTING_KEY, "{}", Instant.now()));
		} finally {
			request.end();
		}
		String traceId = request.getSpanContext().getTraceId();

		Message message = rabbitTemplate.receive(queue.getName(), 20_000);
		assertThat(message).isNotNull();
		String traceparent = message.getMessageProperties().getHeader("traceparent");
		assertThat(traceparent).startsWith("00-" + traceId + "-");

		SpanData publish = await().atMost(Duration.ofSeconds(10)).until(() -> publishSpan(eventId), s -> s != null);
		assertThat(publish.getTraceId()).isEqualTo(traceId);
		assertThat(publish.getParentSpanId()).isEqualTo(request.getSpanContext().getSpanId());
		assertThat(traceparent).startsWith("00-" + traceId + "-" + publish.getSpanId() + "-");
	}

	private String storedTraceparent(UUID id) {
		return jdbc.queryForObject("select traceparent from outbox_event where id = ?", String.class, id);
	}

	private static SpanData publishSpan(UUID eventId) {
		return spans.getFinishedSpanItems().stream()
				.filter(s -> eventId.toString().equals(s.getAttributes().get(AttributeKey.stringKey("messaging.message.id"))))
				.findFirst()
				.orElse(null);
	}
}
