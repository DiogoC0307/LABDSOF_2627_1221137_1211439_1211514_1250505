package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * What the cover request tests share (SCRUM-72, SCRUM-73): the containers, synthetic members, a published shift with
 * its holder, "I can't come", the worker's answers and the notifications as the spec says. Synthetic data only. The
 * deadline check runs every half second here, so SCRUM-72 AC4 is seen as it runs.
 */
@SpringBootTest(properties = {
		"spring.rabbitmq.dynamic=true",
		"escala.shift-confirmation.poll-ms=3600000",
		"escala.cover.check-ms=500"
})
@AutoConfigureMockMvc
abstract class CoverITSupport {

	// Started once for every test class of the cover requests, which then share one Spring context; never stopped
	// between them (Testcontainers removes them when the JVM ends)
	@ServiceConnection
	static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@ServiceConnection
	static final RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	static {
		postgres.start();
		rabbit.start();
	}

	static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

	/** A Saturday at least a week ahead: its 20:00 shift is far from the 2 h alert. */
	static final LocalDate SATURDAY = LocalDate.now(LISBON).plusDays(7)
			.with(TemporalAdjusters.nextOrSame(DayOfWeek.SATURDAY));

	static final Instant SATURDAY_20 = SATURDAY.atTime(20, 0).atZone(LISBON).toInstant();

	static final Instant SUNDAY_08 = SATURDAY.plusDays(1).atTime(8, 0).atZone(LISBON).toInstant();

	@Autowired
	MockMvc mockMvc;

	@Autowired
	RabbitTemplate rabbitTemplate;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	ObjectMapper objectMapper;

	@Autowired
	PiqueteRepository piquetes;

	@Autowired
	AssignmentRepository assignments;

	@Autowired
	CoverRequestService covers;

	// A new member with these functions on the active roster, registered by the admin.
	UUID member(String name, String... functions) throws Exception {
		String list = Arrays.stream(functions).map(each -> "\"" + each + "\"").collect(Collectors.joining(","));
		String licences = List.of(functions).contains("DRIVER")
				? "[{\"licenceClass\":\"C\",\"expiresOn\":\"2033-06-30\"}]"
				: "[]";
		String body = """
				{"fullName":"%s","rank":"FIREFIGHTER_1ST_CLASS","serviceType":"PROFESSIONAL","rosterStatus":"ACTIVE_ROSTER","withinAgeLimit":true,
				 "contact":null,"functions":[%s],"licences":%s,"certifications":[]}
				""".formatted(name, list, licences);
		String response = mockMvc.perform(post("/api/v1/members").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return UUID.fromString(objectMapper.readTree(response).path("id").asString());
	}

	// A published shift with one slot of this role, from start to end.
	Slot shift(SlotRole role, Instant start, Instant end) {
		LocalDate day = start.atZone(LISBON).toLocalDate();
		Piquete piquete = new Piquete(UUID.randomUUID(), day);
		piquete.schedule(day, ShiftPeriod.NIGHT, start, end, 3);
		Slot slot = new Slot(UUID.randomUUID(), role, SlotStatus.FILLED, UUID.randomUUID(), start);
		piquete.addSlot(slot);
		piquetes.save(piquete);
		return slot;
	}

	// The member holds the slot: a CONFIRMED assignment of a published week.
	UUID holds(Slot slot, UUID memberId, Instant start, Instant end) {
		UUID publication = UUID.randomUUID();
		jdbc.update("INSERT INTO week_publication (id, week, status, requested_by, plan, created_at) "
				+ "VALUES (?, '2026-W49', 'PUBLISHED', ?, '{}', now())", publication, MockTokens.SUPERVISOR_ID);
		UUID piqueteId = jdbc.queryForObject("SELECT piquete_id FROM slot WHERE id = ?", UUID.class, slot.getId());
		Assignment assignment = new Assignment(UUID.randomUUID(), publication, piqueteId, slot.getId(), memberId,
				slot.getRole(), start, end, Instant.now());
		assignment.confirm(Instant.now());
		assignments.save(assignment);
		return assignment.getId();
	}

	void unavailable(UUID memberId, Instant start, Instant end) throws Exception {
		mockMvc.perform(post("/api/v1/unavailabilities").header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(memberId, "MEMBER"))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"startsAt\":\"%s\",\"endsAt\":\"%s\"}".formatted(start, end)))
				.andExpect(status().isCreated());
	}

	// The member holding the slot answers "I can't come" (only they, or a supervisor, may: SCRUM-172)
	void cannotCome(Slot slot) throws Exception {
		Map<String, Object> holder = jdbc.queryForMap("SELECT m.id, m.access_role FROM assignment a "
				+ "JOIN member m ON m.id = a.member_id WHERE a.slot_id = ? AND a.status = 'CONFIRMED'", slot.getId());
		cannotCome(slot, MockTokens.bearer((UUID) holder.get("id"), (String) holder.get("access_role")));
	}

	void cannotCome(Slot slot, String token) throws Exception {
		mockMvc.perform(post("/api/v1/slots/" + slot.getId() + "/presence")
						.header(HttpHeaders.AUTHORIZATION, token)
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"decision\":\"CANNOT_COME\"}"))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.slotFreed").value(true));
	}

	Map<String, Object> coverOf(Slot slot) {
		return jdbc.queryForMap("SELECT * FROM cover_request WHERE slot_id = ?", slot.getId());
	}

	// The offers of a cover request, by member.
	Map<UUID, UUID> offersOf(UUID coverId) {
		return jdbc.query("SELECT id, member_id FROM cover_offer WHERE cover_request_id = ?",
				(row, n) -> Map.entry(UUID.fromString(row.getString("member_id")), UUID.fromString(row.getString("id"))),
				coverId).stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
	}

	String offerStatus(UUID offerId) {
		return jdbc.queryForObject("SELECT status FROM cover_offer WHERE id = ?", String.class, offerId);
	}

	// The AvaliacaoPedida queued for one offer.
	String pedidoOf(UUID offerId) {
		return jdbc.queryForObject(
				"SELECT payload FROM outbox_event WHERE routing_key = 'avaliacao.pedida' AND payload LIKE ?", String.class,
				"%\"assignmentId\":\"" + offerId + "\"%");
	}

	void answer(UUID offerId, String result, String... rules) {
		answer(offerId, result, List.of(rules), List.of());
	}

	/** Also with the rules that a supervisor may override (SCRUM-86). */
	void answer(UUID offerId, String result, List<String> rules, List<String> overridable) {
		String body = """
				{"eventId":"%s","type":"AvaliacaoConcluida","schemaVersion":1,"occurredAt":"%s","traceId":"%s",
				 "requestEventId":"%s","assignmentId":"%s","result":"%s","violatedRules":%s,"overridableRules":%s,"engineVersion":"REGRAS_V1"}
				""".formatted(UUID.randomUUID(), Instant.now(), UUID.randomUUID(), UUID.randomUUID(), offerId, result,
				quoted(rules), quoted(overridable));
		MessageProperties properties = new MessageProperties();
		properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
		rabbitTemplate.send("escala.events", "avaliacao.concluida",
				new Message(body.getBytes(StandardCharsets.UTF_8), properties));
	}

	private static String quoted(List<String> codes) {
		return codes.stream().map(code -> "\"" + code + "\"").collect(Collectors.joining(",", "[", "]"));
	}

	// The member's notifications about this cover request
	List<JsonNode> notified(UUID memberId, String role, UUID coverId) throws Exception {
		return notificationsOf(memberId, role).stream()
				.filter(each -> coverId.toString().equals(each.path("coverRequestId").asString("")))
				.toList();
	}

	// The member's notifications, newest first, as GET /api/v1/notifications answers them (and the spec says).
	List<JsonNode> notificationsOf(UUID memberId, String role) throws Exception {
		String body = mockMvc.perform(get("/api/v1/notifications")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(memberId, role)))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		assertThat(Contracts.responseErrors("GET", "/api/v1/notifications", 200, "application/json", body)).isEmpty();
		List<JsonNode> all = new ArrayList<>();
		objectMapper.readTree(body).forEach(all::add);
		return all;
	}

	// POST /api/v1/notifications/{id}/clear (SCRUM-228); the answer is checked against the spec
	MockHttpServletResponse clear(String notificationId, String token) throws Exception {
		return notificationCall("/{id}/clear", "/" + notificationId + "/clear", token, null);
	}

	MockHttpServletResponse notificationCall(String template, String path, String token, String body) throws Exception {
		var request = post("/api/v1/notifications" + path).header(HttpHeaders.AUTHORIZATION, token);
		if (body != null) {
			request = request.contentType(MediaType.APPLICATION_JSON).content(body);
		}
		MockHttpServletResponse response = mockMvc.perform(request).andReturn().getResponse();
		// MockMvc leaves out the body of a 404, which ApiContractIT reads from the running server
		if (!response.getContentAsString().isEmpty()) {
			assertThat(Contracts.responseErrors("POST", "/api/v1/notifications" + template, response.getStatus(),
					"application/json", response.getContentAsString())).isEmpty();
		}
		return response;
	}

	static List<String> types(List<JsonNode> notifications) {
		return notifications.stream().map(each -> each.path("type").asString()).toList();
	}

	/** A driver slot on Saturday at 20:00 that its driver can't come to, and four other members. */
	record DriverCover(Slot slot, UUID coverId, Map<UUID, UUID> offers, UUID vacated, UUID free, UUID onDuty,
			UUID away, UUID notADriver) {
	}

	DriverCover aDriverCantCome() throws Exception {
		UUID vacated = member("Cover Vacated Driver", "DRIVER");
		UUID free = member("Cover Free Driver", "DRIVER");
		UUID onDuty = member("Cover On Duty Driver", "DRIVER");
		UUID away = member("Cover Away Driver", "DRIVER");
		UUID notADriver = member("Cover Crew Member", "CREW_MEMBER");
		Slot slot = shift(SlotRole.DRIVER, SATURDAY_20, SUNDAY_08);
		holds(slot, vacated, SATURDAY_20, SUNDAY_08);
		Instant otherStart = SATURDAY.atTime(18, 0).atZone(LISBON).toInstant();
		Instant otherEnd = SATURDAY.atTime(22, 0).atZone(LISBON).toInstant();
		holds(shift(SlotRole.DRIVER, otherStart, otherEnd), onDuty, otherStart, otherEnd);
		unavailable(away, SATURDAY.atTime(19, 0).atZone(LISBON).toInstant(),
				SATURDAY.atTime(23, 0).atZone(LISBON).toInstant());

		cannotCome(slot);
		UUID coverId = (UUID) coverOf(slot).get("id");
		return new DriverCover(slot, coverId, offersOf(coverId), vacated, free, onDuty, away, notADriver);
	}
}
