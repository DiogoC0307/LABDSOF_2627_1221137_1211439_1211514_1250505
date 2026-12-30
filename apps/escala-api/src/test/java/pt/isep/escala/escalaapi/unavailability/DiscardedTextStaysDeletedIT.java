package pt.isep.escala.escalaapi.unavailability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import tools.jackson.databind.ObjectMapper;

/**
 * A member discards or confirms a message at the moment the worker's answer is being stored (SCRUM-75, RNF09): the
 * free text stays deleted, whichever of the two ends first. The answer is given straight to the listener. Each side
 * reads the clock after it has read the message and before it writes, so the clock holds it there.
 */
@SpringBootTest(properties = { "spring.rabbitmq.dynamic=true", "escala.ai.enabled=true",
		"escala.unavailability-messages.per-hour=100000" })
@AutoConfigureMockMvc
@Testcontainers
class DiscardedTextStaysDeletedIT {

	static final String PATH = "/api/v1/unavailability-messages/";
	static final String MARKER = "MARKER-75-30";
	static final Instant NOW = Instant.parse("2026-11-22T10:00:00Z");
	static final String SATURDAY = """
			[{"startDate":"2026-11-28","endDate":"2026-11-28","startTime":"08:00","endTime":"13:00"}]""";

	static final HoldingClock CLOCK = new HoldingClock();

	@TestConfiguration
	static class Clocks {

		@Bean
		@Primary
		Clock holdingClock() {
			return CLOCK;
		}
	}

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	ObjectMapper objectMapper;

	@Autowired
	TransactionTemplate transactions;

	@Autowired
	UnavailabilityMessageService service;

	@Autowired
	UnavailabilityMessageRepository messages;

	@Autowired
	ExtracaoConcluidaListener listener;

	final ExecutorService pool = Executors.newFixedThreadPool(2);

	@BeforeEach
	void clean() {
		CLOCK.now = NOW;
		jdbc.update("DELETE FROM unavailability_message");
		jdbc.update("DELETE FROM unavailability");
		jdbc.update("DELETE FROM outbox_event");
	}

	@AfterEach
	void stop() {
		pool.shutdownNow();
	}

	@Test
	@DisplayName("TC-SCRUM-75-30 the member discards while the answer, which has read the message, is not stored yet: the text stays deleted and the message can't be confirmed")
	void discardingWhileTheAnswerIsStored() throws Exception {
		UUID id = sent();
		Hold answering = new Hold();
		Future<?> answer = pool.submit(answering.around(() -> answer(id)));
		answering.reached();

		Future<Integer> discard = pool.submit(() -> discard(id));
		endedOrWaiting(discard);
		answering.release();

		answer.get(15, TimeUnit.SECONDS);
		assertThat(discard.get(15, TimeUnit.SECONDS)).isEqualTo(204);
		discarded(id);
	}

	@Test
	@DisplayName("TC-SCRUM-75-31 the answer arrives while the discard is being stored: it waits, finds the message discarded and is ignored")
	void theAnswerArrivesDuringTheDiscard() throws Exception {
		UUID id = sent();
		CountDownLatch written = new CountDownLatch(1);
		Future<?> discard = pool.submit(() -> transactions.executeWithoutResult(tx -> {
			assertThat(service.discard(MockTokens.MEMBER_ID, id)).isTrue();
			messages.flush();
			written.countDown();
			// Stored only once the answer waits for it
			await().atMost(Duration.ofSeconds(15)).until(this::someoneWaits);
		}));
		assertThat(written.await(15, TimeUnit.SECONDS)).isTrue();

		answer(id);

		discard.get(30, TimeUnit.SECONDS);
		discarded(id);
	}

	@Test
	@DisplayName("TC-SCRUM-75-32 the answer is stored while the member, whose request has read the message, is discarding it: the text is deleted")
	void theAnswerIsStoredBeforeTheDiscard() throws Exception {
		UUID id = sent();
		Hold discarding = new Hold();
		Future<Integer> discard = pool.submit(discarding.around(() -> discard(id)));
		discarding.reached();

		Future<?> answer = pool.submit(() -> answer(id));
		endedOrWaiting(answer);
		discarding.release();

		assertThat(discard.get(15, TimeUnit.SECONDS)).isEqualTo(204);
		answer.get(15, TimeUnit.SECONDS);
		discarded(id);
	}

	@Test
	@DisplayName("TC-SCRUM-75-33 the member confirms the first of two answers while the second, which has read the message, is not stored yet: the text stays deleted and the dates are saved once")
	void confirmingWhileAnotherAnswerIsStored() throws Exception {
		UUID id = sent();
		Hold answering = new Hold();
		Future<?> second = pool.submit(answering.around(() -> answer(id)));
		answering.reached();

		Future<?> first = pool.submit(() -> answer(id));
		endedOrWaiting(first);
		boolean firstIsStored = first.isDone();
		if (firstIsStored) {
			assertThat(confirm(id)).isEqualTo(200);
		}
		answering.release();
		second.get(15, TimeUnit.SECONDS);
		first.get(15, TimeUnit.SECONDS);
		if (!firstIsStored) {
			assertThat(confirm(id)).isEqualTo(200);
		}

		confirmed(id);
	}

	@Test
	@DisplayName("TC-SCRUM-75-34 a second answer arrives while the member, whose request has read the message, is confirming it: the text is deleted and the dates are saved once")
	void anotherAnswerIsStoredBeforeTheConfirmation() throws Exception {
		UUID id = sent();
		answer(id);
		Hold confirming = new Hold();
		Future<Integer> confirmation = pool.submit(confirming.around(() -> confirm(id)));
		confirming.reached();

		Future<?> second = pool.submit(() -> answer(id));
		endedOrWaiting(second);
		confirming.release();

		assertThat(confirmation.get(15, TimeUnit.SECONDS)).isEqualTo(200);
		second.get(15, TimeUnit.SECONDS);
		confirmed(id);
	}

	@Test
	@DisplayName("TC-SCRUM-75-30 with nobody at the same time, the answer given to the listener is stored and the text waits for the member")
	void theAnswerAlone() throws Exception {
		UUID id = sent();
		answer(id);
		assertThat(row(id)).containsEntry("status", "PROPOSED").containsEntry("method", "MODEL");
		assertThat((String) row(id).get("free_text")).startsWith(MARKER);
	}

	// ---- What is left ----

	private void discarded(UUID id) throws Exception {
		assertThat(row(id)).containsEntry("status", "DISCARDED").containsEntry("free_text", null);
		assertThat(outboxRowsWithTheText()).isZero();
		assertThat(confirm(id)).isEqualTo(409);
		assertThat(savedPeriods()).isZero();
	}

	private void confirmed(UUID id) {
		assertThat(row(id)).containsEntry("status", "CONFIRMED").containsEntry("free_text", null);
		assertThat(outboxRowsWithTheText()).isZero();
		assertThat(savedPeriods()).isEqualTo(1);
	}

	Map<String, Object> row(UUID id) {
		return jdbc.queryForMap("""
				SELECT status, free_text, proposal IS NOT NULL AS has_proposal, method, closed_at IS NOT NULL AS closed
				FROM unavailability_message WHERE id = ?""", id);
	}

	int outboxRowsWithTheText() {
		return jdbc.queryForObject("SELECT count(*) FROM outbox_event WHERE payload LIKE ?", Integer.class,
				"%" + MARKER + "%");
	}

	private int savedPeriods() {
		return jdbc.queryForObject("SELECT count(*) FROM unavailability", Integer.class);
	}

	// ---- What the two sides do ----

	UUID sent() throws Exception {
		String body = mockMvc.perform(post("/api/v1/unavailability-messages")
				.header(HttpHeaders.AUTHORIZATION, MockTokens.member()).contentType(MediaType.APPLICATION_JSON)
				.content("{\"text\":\"" + MARKER + " não posso sábado de manhã\"}")).andReturn().getResponse()
				.getContentAsString();
		return UUID.fromString(objectMapper.readTree(body).path("id").asString());
	}

	int discard(UUID id) throws Exception {
		return mockMvc.perform(delete(PATH + id).header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andReturn().getResponse().getStatus();
	}

	int confirm(UUID id) throws Exception {
		return mockMvc.perform(post(PATH + id + "/confirm").header(HttpHeaders.AUTHORIZATION, MockTokens.member())
				.contentType(MediaType.APPLICATION_JSON).content("{\"periods\":" + SATURDAY + "}"))
				.andReturn().getResponse().getStatus();
	}

	/** One more answer of the worker to the same message, with its own eventId. */
	Void answer(UUID id) {
		UUID request = jdbc.queryForObject("SELECT request_event_id FROM unavailability_message WHERE id = ?", UUID.class,
				id);
		MessageProperties properties = new MessageProperties();
		properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
		listener.onConcluida(new Message("""
				{"eventId":"%s","type":"ExtracaoConcluida","schemaVersion":2,"occurredAt":"%s","traceId":"%s",
				 "requestEventId":"%s","unavailabilityRequestId":"%s","periods":%s,"method":"MODEL",
				 "model":"synthetic-model","latencyMs":1200}
				""".formatted(UUID.randomUUID(), NOW, UUID.randomUUID(), request, id, SATURDAY)
				.getBytes(StandardCharsets.UTF_8), properties));
		return null;
	}

	private void endedOrWaiting(Future<?> side) {
		await().atMost(Duration.ofSeconds(15)).until(() -> side.isDone() || someoneWaits());
	}

	private boolean someoneWaits() {
		return Boolean.TRUE.equals(jdbc.queryForObject(
				"SELECT count(*) > 0 FROM pg_stat_activity WHERE wait_event_type = 'Lock'", Boolean.class));
	}

	/** Holds one side the first time it reads the clock, until it is released. */
	static final class Hold {

		private final CountDownLatch reached = new CountDownLatch(1);
		private final CountDownLatch released = new CountDownLatch(1);

		<T> Callable<T> around(Callable<T> work) {
			return () -> {
				CLOCK.holds.set(this);
				try {
					return work.call();
				} finally {
					CLOCK.holds.remove();
				}
			};
		}

		void reached() throws InterruptedException {
			assertThat(reached.await(15, TimeUnit.SECONDS)).isTrue();
		}

		void release() {
			released.countDown();
		}
	}

	/** A fixed clock that stops the thread that has a {@link Hold}. */
	static final class HoldingClock extends Clock {

		final ThreadLocal<Hold> holds = new ThreadLocal<>();
		volatile Instant now = NOW;

		@Override
		public Instant instant() {
			Hold hold = holds.get();
			if (hold != null) {
				holds.remove();
				hold.reached.countDown();
				try {
					assertThat(hold.released.await(30, TimeUnit.SECONDS)).isTrue();
				} catch (InterruptedException e) {
					Thread.currentThread().interrupt();
				}
			}
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}
	}
}
