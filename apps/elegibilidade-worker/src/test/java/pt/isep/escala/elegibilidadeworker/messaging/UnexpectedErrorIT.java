package pt.isep.escala.elegibilidadeworker.messaging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.rabbit.connection.CachingConnectionFactory;
import org.springframework.amqp.rabbit.core.RabbitAdmin;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.elegibilidadeworker.extracao.UnavailabilityExtractor;

/**
 * SCRUM-208: an error no one expects, whose message and cause hold what a member wrote, in a listener and in a
 * scheduled job. With the levels of dev.
 */
@SpringBootTest(properties = {
		"spring.rabbitmq.dynamic=true",
		"escala.messaging.retry-stages=" + MessagingTestSupport.TEST_RETRY_STAGES,
		"logging.level.root=INFO",
		"logging.level.pt.isep.escala=DEBUG"})
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class UnexpectedErrorIT {

	private static final String QUEUE = "worker.extracao-pedida";

	private static final String REJECTED_ROW = "org.springframework.dao.DataIntegrityViolationException";

	private static final String OWN_PLACE = "at=pt\\.isep\\.escala\\.elegibilidadeworker\\.\\S+\\(\\w+\\.java:\\d+\\)";

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	static CachingConnectionFactory connection;

	@BeforeAll
	static void shortRetryQueues() {
		connection = MessagingTestSupport.adminConnection(rabbit);
		MessagingTestSupport.declareShortRetryQueues(new RabbitAdmin(connection), QUEUE);
	}

	@AfterAll
	static void closeBroker() {
		connection.destroy();
	}

	@TestConfiguration
	static class FailingExtractor {

		/** Fails with the text it was given, as a library could. */
		@Bean
		UnavailabilityExtractor failingExtractor() {
			return (text, referenceDate) -> {
				throw new IllegalStateException("cannot read " + text, new IllegalArgumentException("unexpected value " + text));
			};
		}
	}

	@Autowired
	RabbitTemplate rabbitTemplate;

	@Autowired
	JdbcTemplate jdbc;

	private static String marker() {
		return "LEAKMARK" + UUID.randomUUID().toString().substring(0, 8);
	}

	/** Only the lines of this test: the services of other test classes, whose database is gone, log in the same output. */
	private static List<String> linesWith(CapturedOutput output, String part) {
		return output.getAll().lines().filter(line -> line.contains(part)).toList();
	}

	@Test
	@DisplayName("TC-SCRUM-208-05 a listener that fails, in each retry and in the last one, is logged with its classes, its place and the trace ID, without the text")
	void failedListenerIsLoggedWithoutTheText(CapturedOutput output) {
		String marker = marker();
		String traceId = UUID.randomUUID().toString();
		MessagingTestSupport.send(rabbitTemplate, "extracao.pedida", """
				{"eventId":"%s","type":"ExtracaoPedida","schemaVersion":1,"occurredAt":"%s","traceId":"%s",
				 "unavailabilityRequestId":"%s","freeText":"tenho consulta na terça %s","referenceDate":"2026-10-26"}
				""".formatted(UUID.randomUUID(), Instant.now(), traceId, UUID.randomUUID(), marker)
				.getBytes(StandardCharsets.UTF_8));

		Message dead = MessagingTestSupport.awaitDeadLetter(rabbitTemplate, QUEUE + ".dlq", Duration.ofSeconds(30));
		assertThat(new String(dead.getBody(), StandardCharsets.UTF_8)).contains(marker);
		await().pollDelay(Duration.ofSeconds(1)).until(() -> true);

		assertThat(output.getAll()).doesNotContain(marker);
		assertThat(linesWith(output, traceId)).hasSize(4).allSatisfy(line -> assertThat(line)
				.contains("listener failed", "queue=" + QUEUE, "type=ExtracaoPedida", "traceId=" + traceId,
						"java.lang.IllegalStateException <- java.lang.IllegalArgumentException")
				.containsPattern(OWN_PLACE));
	}

	@Test
	@DisplayName("TC-SCRUM-208-03 a scheduled job that fails is logged without the text, and runs again")
	void failedScheduledJobIsLoggedWithoutTheText(CapturedOutput output) {
		String marker = marker();
		UUID eventId = UUID.randomUUID();
		// PostgreSQL puts the rejected row in the message of the error, as it did on dev on 2026-11-01 (SCRUM-94)
		jdbc.execute("ALTER TABLE outbox_event ADD CONSTRAINT tc_scrum_208_03 CHECK (id <> '" + eventId
				+ "'::uuid OR published_at IS NULL)");
		try {
			jdbc.update("INSERT INTO outbox_event (id, created_at, payload, routing_key) VALUES (?, ?, ?, ?)",
					eventId, Timestamp.from(Instant.now()), marker, "extracao.concluida");

			await().atMost(Duration.ofSeconds(15)).until(() -> linesWith(output, REJECTED_ROW).size() >= 2);
		} finally {
			jdbc.execute("ALTER TABLE outbox_event DROP CONSTRAINT tc_scrum_208_03");
		}
		await().atMost(Duration.ofSeconds(15)).until(() -> Boolean.TRUE.equals(jdbc.queryForObject(
				"SELECT published_at IS NOT NULL FROM outbox_event WHERE id = ?", Boolean.class, eventId)));

		assertThat(output.getAll()).doesNotContain(marker);
		assertThat(linesWith(output, REJECTED_ROW)).allSatisfy(line -> assertThat(line).contains("ERROR",
				"scheduled job failed", "<- pt.isep.escala.elegibilidadeworker.outbox.OutboxPublisher"));
	}
}
