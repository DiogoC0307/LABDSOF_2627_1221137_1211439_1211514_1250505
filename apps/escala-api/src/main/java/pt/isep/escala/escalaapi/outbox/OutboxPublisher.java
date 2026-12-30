package pt.isep.escala.escalaapi.outbox;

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
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.AmqpException;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.connection.CorrelationData;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The outbox relay. A row is marked published only once the broker has confirmed the message (publisher confirms,
 * SCRUM-155): a message the broker refuses, or does not confirm in time, stays in the outbox and is published again.
 * A message published again after it was confirmed reaches the consumer twice; its eventId makes the second delivery
 * change nothing (ADR 0009, RNF05). One copy of the API sends at a time, so the rows keep their order (SCRUM-215).
 */
@Component
class OutboxPublisher {

	public static final String EXCHANGE = "escala.events";

	static final long CONFIRM_TIMEOUT_MS = 10_000;

	private static final Logger log = LoggerFactory.getLogger(OutboxPublisher.class);

	private final OutboxEventRepository outbox;
	private final RabbitTemplate rabbitTemplate;
	private final Tracer tracer;

	/** The OpenTelemetry bean if there is one (tests), else the global one: the Java agent's, or a no-op. */
	OutboxPublisher(OutboxEventRepository outbox, RabbitTemplate rabbitTemplate,
			ObjectProvider<OpenTelemetry> openTelemetry) {
		if (!rabbitTemplate.getConnectionFactory().isPublisherConfirms()) {
			// Without confirms no row would ever be marked published (SCRUM-155).
			throw new IllegalStateException("the outbox relay needs spring.rabbitmq.publisher-confirm-type=correlated");
		}
		this.outbox = outbox;
		this.rabbitTemplate = rabbitTemplate;
		this.tracer = openTelemetry.getIfAvailable(GlobalOpenTelemetry::get).getTracer("escala.outbox");
	}

	@Scheduled(fixedDelay = 500)
	@Transactional
	void publishPending() {
		if (!outbox.tryLock("outbox-relay")) {
			return;
		}
		for (OutboxEvent event : outbox.findByPublishedAtIsNullOrderByCreatedAtAsc()) {
			if (!publish(event)) {
				// The rows after it wait for the next run, so they keep their order. The rows confirmed so far are committed.
				return;
			}
		}
	}

	/** SCRUM-93: the publish span's parent is the context stored with the row, so the event stays in the request's trace. */
	private boolean publish(OutboxEvent event) {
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
			CorrelationData confirmation = new CorrelationData(event.getId().toString());
			rabbitTemplate.send(EXCHANGE, event.getRoutingKey(), message, confirmation);
			if (!confirmation.getFuture().get(CONFIRM_TIMEOUT_MS, TimeUnit.MILLISECONDS).ack()) {
				span.setStatus(StatusCode.ERROR, "not confirmed by the broker");
				log.warn("outbox not confirmed (nack) routingKey={} eventId={}, will publish again",
						event.getRoutingKey(), event.getId());
				return false;
			}
			event.markPublished(Instant.now());
			outbox.save(event);
			log.info("outbox published routingKey={} eventId={}", event.getRoutingKey(), event.getId());
			return true;
		} catch (AmqpException | ExecutionException | TimeoutException e) {
			return notConfirmed(span, event, e);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			return notConfirmed(span, event, e);
		} finally {
			span.end();
		}
	}

	/** The exception's message is not logged (SCRUM-94), only its class. */
	private static boolean notConfirmed(Span span, OutboxEvent event, Exception e) {
		span.recordException(e);
		span.setStatus(StatusCode.ERROR);
		log.warn("outbox not confirmed ({}) routingKey={} eventId={}, will publish again", e.getClass().getSimpleName(),
				event.getRoutingKey(), event.getId());
		return false;
	}
}
