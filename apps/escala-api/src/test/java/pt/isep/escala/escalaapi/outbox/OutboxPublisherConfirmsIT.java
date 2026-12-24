package pt.isep.escala.escalaapi.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.QueueBuilder.Overflow;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;

/**
 * TC-SCRUM-155-02 against a real broker. A queue with no room that rejects publishes makes the broker answer nack; the
 * row must stay unpublished until the broker confirms it.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@Testcontainers
class OutboxPublisherConfirmsIT {

	private static final String ROUTING_KEY = "test.scrum-155.full";

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@Autowired
	RabbitAdmin rabbitAdmin;

	@Autowired
	JdbcTemplate jdbc;

	@Test
	@DisplayName("TC-SCRUM-155-02 a row the broker refuses (nack) stays unpublished, then is published once confirmed")
	void nackKeepsRowUntilConfirmed() {
		Queue full = QueueBuilder.nonDurable("test.scrum-155.full").maxLength(0).overflow(Overflow.rejectPublish).build();
		rabbitAdmin.declareQueue(full);
		rabbitAdmin.declareBinding(BindingBuilder.bind(full).to(new TopicExchange(OutboxPublisher.EXCHANGE)).with(ROUTING_KEY));
		UUID eventId = UUID.randomUUID();
		jdbc.update("insert into outbox_event (id, created_at, payload, routing_key) values (?, ?, ?, ?)",
				eventId, OffsetDateTime.now(), "{}", ROUTING_KEY);

		await().during(Duration.ofSeconds(3)).atMost(Duration.ofSeconds(5))
				.untilAsserted(() -> assertThat(publishedAt(eventId)).isNull());

		rabbitAdmin.deleteQueue(full.getName());

		await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> assertThat(publishedAt(eventId)).isNotNull());
	}

	private OffsetDateTime publishedAt(UUID id) {
		return jdbc.queryForObject("select published_at from outbox_event where id = ?", OffsetDateTime.class, id);
	}
}
