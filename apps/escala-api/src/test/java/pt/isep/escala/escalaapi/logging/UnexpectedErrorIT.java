package pt.isep.escala.escalaapi.logging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import io.micrometer.core.instrument.MeterRegistry;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.outbox.OutboxEvent;
import pt.isep.escala.escalaapi.outbox.OutboxEventRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * SCRUM-208: an error no handler expects, whose message and cause hold what a member wrote. Through a real server,
 * because the line with the message was written by Tomcat, which MockMvc does not have. With the levels of dev.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
		"spring.rabbitmq.dynamic=true",
		"escala.ai.enabled=true",
		"logging.level.root=INFO",
		"logging.level.pt.isep.escala=DEBUG"})
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class UnexpectedErrorIT {

	private static final String CLASSES = "exception=java.lang.IllegalStateException <- java.lang.IllegalArgumentException";

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@LocalServerPort
	int port;

	@Autowired
	ObjectMapper objectMapper;

	@Autowired
	RabbitTemplate rabbitTemplate;

	@Autowired
	MeterRegistry metrics;

	/** Fails with the event it was given, which holds the free text, as a database or a library could. */
	@MockitoBean
	OutboxEventRepository outbox;

	private static IllegalStateException failureWith(String text) {
		return new IllegalStateException("cannot store " + text, new IllegalArgumentException("unexpected value " + text));
	}

	private HttpResponse<String> sendFreeText(String text, String traceId) throws Exception {
		when(outbox.save(any())).thenAnswer(call -> {
			throw failureWith(call.<OutboxEvent>getArgument(0).getPayload());
		});
		HttpRequest request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/v1/unavailability-messages"))
				.header("Authorization", MockTokens.member())
				.header("Content-Type", "application/json")
				.header("X-Trace-Id", traceId)
				.POST(HttpRequest.BodyPublishers.ofString("{\"text\":\"tenho consulta na terça " + text + "\"}"))
				.build();
		try (HttpClient http = HttpClient.newHttpClient()) {
			return http.send(request, HttpResponse.BodyHandlers.ofString());
		}
	}

	/** Only the lines of this test: the services of other test classes, whose database is gone, log in the same output. */
	private static List<String> linesWith(CapturedOutput output, String part) {
		return output.getAll().lines().filter(line -> line.contains(part)).toList();
	}

	@Test
	@DisplayName("TC-SCRUM-208-01 an unexpected error is logged with its classes, its place and the trace ID, without the text")
	void unexpectedErrorIsLoggedWithoutTheText(CapturedOutput output) throws Exception {
		String marker = LogLeakSupport.marker();
		String traceId = UUID.randomUUID().toString();

		assertThat(sendFreeText(marker, traceId).statusCode()).isEqualTo(500);

		await().pollDelay(Duration.ofSeconds(1)).until(() -> true);
		assertThat(output.getAll()).doesNotContain(marker);
		assertThat(linesWith(output, traceId)).filteredOn(line -> line.contains("ERROR")).singleElement()
				.satisfies(line -> assertThat(line).contains("request failed", "status=500", "traceId=" + traceId, CLASSES)
				.containsPattern("at=pt\\.isep\\.escala\\.escalaapi\\.\\S+\\(\\w+\\.java:\\d+\\)"));
	}

	@Test
	@DisplayName("TC-SCRUM-208-02 an unexpected error answers 500 with the JSON error body, without the text")
	void unexpectedErrorAnswersTheUsualBody() throws Exception {
		String marker = LogLeakSupport.marker();

		HttpResponse<String> response = sendFreeText(marker, UUID.randomUUID().toString());

		assertThat(response.statusCode()).isEqualTo(500);
		assertThat(response.headers().firstValue("Content-Type")).hasValueSatisfying(
				type -> assertThat(type).startsWith("application/json"));
		assertThat(response.body()).doesNotContain(marker);
		JsonNode body = objectMapper.readTree(response.body());
		assertThat(body.propertyNames()).containsExactlyInAnyOrder("timestamp", "status", "error", "path");
		assertThat(body.path("status").asInt()).isEqualTo(500);
		assertThat(body.path("error").asString()).isEqualTo("Internal Server Error");
		assertThat(body.path("path").asString()).isEqualTo("/api/v1/unavailability-messages");
		assertThat(metrics.get("http.server.requests").tag("status", "500").tag("exception", "IllegalStateException")
				.timer().count()).as("the metric keeps the class of the error").isPositive();
	}

	@Test
	@DisplayName("TC-SCRUM-208-03 a scheduled job that fails is logged without the text, and runs again")
	void failedScheduledJobIsLoggedWithoutTheText(CapturedOutput output) {
		String marker = LogLeakSupport.marker();
		AtomicInteger runs = new AtomicInteger();
		when(outbox.tryLock(any())).thenReturn(true);
		when(outbox.findByPublishedAtIsNullOrderByCreatedAtAsc()).thenAnswer(call -> {
			if (runs.incrementAndGet() > 2) {
				return List.of();
			}
			throw failureWith(marker);
		});

		await().atMost(Duration.ofSeconds(15)).until(() -> runs.get() > 2);
		assertThat(output.getAll()).doesNotContain(marker);
		assertThat(linesWith(output, CLASSES)).hasSize(2).allSatisfy(line -> assertThat(line)
				.contains("ERROR", "scheduled job failed")
				.containsPattern("at=pt\\.isep\\.escala\\.escalaapi\\.\\S+\\(\\w+\\.java:\\d+\\)"));
	}

	@Test
	@DisplayName("TC-SCRUM-208-05 a listener that fails is logged with its classes, its place and the trace ID, without the value")
	void failedListenerIsLoggedWithoutTheValue(CapturedOutput output) {
		String marker = LogLeakSupport.marker();
		String traceId = UUID.randomUUID().toString();
		// the date parser puts the value it cannot read in its message
		LogLeakSupport.send(rabbitTemplate, "risco.atualizado", """
				{"eventId":"%s","type":"RiscoAtualizado","schemaVersion":1,"occurredAt":"%s","traceId":"%s",
				 "dico":"1312","rcm":3,"forecastDate":"%s","source":"IPMA"}
				""".formatted(UUID.randomUUID(), Instant.now(), traceId, marker));

		LogLeakSupport.awaitListenerFailure(output);
		assertThat(output.getAll()).doesNotContain(marker);
		assertThat(linesWith(output, traceId)).first().satisfies(line -> assertThat(line)
				.contains("listener failed", "type=RiscoAtualizado", "traceId=" + traceId, "java.time.format.DateTimeParseException",
						"at=java.base/java.time.", "pt.isep.escala.escalaapi.risk.RiscoAtualizadoListener.onRisco(RiscoAtualizadoListener.java:"));
	}
}
