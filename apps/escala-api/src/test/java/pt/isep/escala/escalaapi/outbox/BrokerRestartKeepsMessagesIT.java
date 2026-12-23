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
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;

/**
 * TC-SCRUM-155-01: an event the relay has published, and nobody has consumed yet (worker stopped), is still in its
 * durable queue after the broker restarts. The container keeps its hostname and its data folder across the restart,
 * as the StatefulSet pod does with its volume in Kubernetes.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@Testcontainers
class BrokerRestartKeepsMessagesIT {

	private static final String QUEUE = "test.scrum-155.durable";
	private static final String ROUTING_KEY = "test.scrum-155.durable";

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
	@DisplayName("TC-SCRUM-155-01 a confirmed, unconsumed event is still queued after the broker restarts")
	void messageSurvivesBrokerRestart() throws Exception {
		Queue queue = QueueBuilder.durable(QUEUE).build();
		rabbitAdmin.declareQueue(queue);
		rabbitAdmin.declareBinding(BindingBuilder.bind(queue).to(new TopicExchange(OutboxPublisher.EXCHANGE)).with(ROUTING_KEY));
		UUID eventId = UUID.randomUUID();
		jdbc.update("insert into outbox_event (id, created_at, payload, routing_key) values (?, ?, ?, ?)",
				eventId, OffsetDateTime.now(), "{\"eventId\":\"" + eventId + "\"}", ROUTING_KEY);
		await().atMost(Duration.ofSeconds(15)).untilAsserted(() -> assertThat(
				jdbc.queryForObject("select published_at from outbox_event where id = ?", OffsetDateTime.class, eventId))
				.isNotNull());
		assertThat(messagesIn(QUEUE)).isEqualTo("1");

		rabbit.getDockerClient().restartContainerCmd(rabbit.getContainerId()).exec();
		await().atMost(Duration.ofSeconds(60)).ignoreExceptions().untilAsserted(() ->
				assertThat(rabbit.execInContainer("rabbitmqctl", "await_startup").getExitCode()).isZero());

		assertThat(messagesIn(QUEUE)).isEqualTo("1");
	}

	private static String messagesIn(String queue) throws Exception {
		ExecResult result = rabbit.execInContainer("rabbitmqctl", "list_queues", "-q", "--no-table-headers", "name", "messages");
		return result.getStdout().lines()
				.map(line -> line.split("\\s+"))
				.filter(columns -> columns.length == 2 && columns[0].equals(queue))
				.map(columns -> columns[1])
				.findFirst()
				.orElse("absent");
	}
}
