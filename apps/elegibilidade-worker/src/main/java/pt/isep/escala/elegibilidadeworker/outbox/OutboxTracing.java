package pt.isep.escala.elegibilidadeworker.outbox;

import io.opentelemetry.api.trace.Span;
import io.opentelemetry.api.trace.propagation.W3CTraceContextPropagator;
import io.opentelemetry.context.Context;
import io.opentelemetry.context.propagation.TextMapGetter;
import io.opentelemetry.context.propagation.TextMapPropagator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.amqp.core.MessageProperties;

/**
 * SCRUM-93: keeps one trace across the outbox. The row stores the W3C {@code traceparent} of the span that wrote it,
 * and the relay publishes the row under that context. With no active span (no Java agent, a scheduled job) nothing
 * is stored and the relay starts a new trace, as before.
 */
final class OutboxTracing {

	static final String TRACEPARENT = "traceparent";

	private static final TextMapPropagator PROPAGATOR = W3CTraceContextPropagator.getInstance();

	private static final TextMapGetter<String> STORED = new TextMapGetter<>() {
		@Override
		public Iterable<String> keys(String carrier) {
			return List.of(TRACEPARENT);
		}

		@Override
		public String get(String carrier, String key) {
			return TRACEPARENT.equals(key) ? carrier : null;
		}
	};

	private OutboxTracing() {
	}

	/** The current span's {@code traceparent}, or null when there is no valid span. */
	static String currentTraceparent() {
		if (!Span.current().getSpanContext().isValid()) {
			return null;
		}
		Map<String, String> carrier = new HashMap<>();
		PROPAGATOR.inject(Context.current(), carrier, Map::put);
		return carrier.get(TRACEPARENT);
	}

	/** The stored context as the parent, or the current one when the row has none or it is not valid. */
	static Context parentOf(String traceparent) {
		if (traceparent == null || traceparent.isBlank()) {
			return Context.current();
		}
		return PROPAGATOR.extract(Context.current(), traceparent, STORED);
	}

	/** Writes the context's {@code traceparent} into the message headers. */
	static void inject(Context context, MessageProperties properties) {
		PROPAGATOR.inject(context, properties, MessageProperties::setHeader);
	}
}
