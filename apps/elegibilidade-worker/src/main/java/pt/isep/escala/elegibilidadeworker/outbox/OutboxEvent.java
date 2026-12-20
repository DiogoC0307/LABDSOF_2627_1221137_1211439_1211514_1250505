package pt.isep.escala.elegibilidadeworker.outbox;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "outbox_event")
public class OutboxEvent {

	@Id
	private UUID id;

	@Column(nullable = false)
	private String routingKey;

	@Column(nullable = false, columnDefinition = "TEXT")
	private String payload;

	@Column(nullable = false)
	private Instant createdAt;

	private Instant publishedAt;

	/** W3C traceparent of the span that wrote the row (SCRUM-93); null when there was none. */
	@Column(length = 55)
	private String traceparent;

	protected OutboxEvent() {
	}

	public OutboxEvent(UUID id, String routingKey, String payload, Instant createdAt) {
		this.id = id;
		this.routingKey = routingKey;
		this.payload = payload;
		this.createdAt = createdAt;
		this.traceparent = OutboxTracing.currentTraceparent();
	}

	public UUID getId() {
		return id;
	}

	public String getRoutingKey() {
		return routingKey;
	}

	public String getPayload() {
		return payload;
	}

	public String getTraceparent() {
		return traceparent;
	}

	public void markPublished(Instant at) {
		this.publishedAt = at;
	}
}
