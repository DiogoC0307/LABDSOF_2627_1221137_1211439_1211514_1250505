package pt.isep.escala.elegibilidadeworker.outbox;

import io.opentelemetry.api.GlobalOpenTelemetry;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.SpanKind;
import io.opentelemetry.api.trace.StatusCode;
import io.opentelemetry.api.trace.Tracer;
import io.opentelemetry.context.Context;
import io.opentelemetry.context.Scope;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
class OutboxPublisher {

	public static final String EXCHANGE = "escala.events";

	private static final Logger log = LoggerFactory.getLogger(OutboxPublisher.class);

	private final OutboxEventRepository outbox;
	private final RabbitTemplate rabbitTemplate;
	private final Tracer tracer;

	/** The OpenTelemetry bean if there is one (tests), else the global one: the Java agent's, or a no-op. */
	OutboxPublisher(OutboxEventRepository outbox, RabbitTemplate rabbitTemplate,
			ObjectProvider<OpenTelemetry> openTelemetry) {
		this.outbox = outbox;
		this.rabbitTemplate = rabbitTemplate;
		this.tracer = openTelemetry.getIfAvailable(GlobalOpenTelemetry::get).getTracer("escala.outbox");
	}

	@Scheduled(fixedDelay = 500)
	@Transactional
	void publishPending() {
		for (OutboxEvent event : outbox.findByPublishedAtIsNullOrderByCreatedAtAsc()) {
			publish(event);
		}
	}

	/** SCRUM-93: the publish span's parent is the context stored with the row, so the event stays in the request's trace. */
	private void publish(OutboxEvent event) {
		Span span = tracer.spanBuilder("outbox publish " + event.getRoutingKey())
				.setParent(OutboxTracing.parentOf(event.getTraceparent()))
				.setSpanKind(SpanKind.INTERNAL)
				.setAttribute("messaging.system", "rabbitmq")
				.setAttribute("messaging.destination.name", EXCHANGE)
				.setAttribute("messaging.rabbitmq.destination.routing_key", event.getRoutingKey())
				.setAttribute("messaging.message.id", event.getId().toString())
				.startSpan();
		try (Scope ignored = span.makeCurrent()) {
			MessageProperties properties = new MessageProperties();
			properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
			OutboxTracing.inject(Context.current(), properties);
			Message message = new Message(event.getPayload().getBytes(StandardCharsets.UTF_8), properties);
			rabbitTemplate.send(EXCHANGE, event.getRoutingKey(), message);
			event.markPublished(Instant.now());
			outbox.save(event);
			log.info("outbox published routingKey={} eventId={}", event.getRoutingKey(), event.getId());
		} catch (RuntimeException e) {
			span.recordException(e);
			span.setStatus(StatusCode.ERROR);
			throw e;
		} finally {
			span.end();
		}
	}
}
