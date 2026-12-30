package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.temporal.IsoFields;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import pt.isep.escala.escalaapi.notification.Notifications;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Publishing weekly schedule integration tests
 * 
 * The supervisor sends the week, each member on it is checked by the eligibility rules, and only then is the
 * week published, with its members notified, or blocked with its conflicts.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@AutoConfigureMockMvc
@Testcontainers
class WeekPublicationIT {

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	// Each test takes the next week from four weeks ahead, so they never share a week
	private static final AtomicInteger NEXT_WEEK = new AtomicInteger(4);

	@Autowired
	MockMvc mockMvc;

	@Autowired
	RabbitTemplate rabbitTemplate;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	ObjectMapper objectMapper;

	@Autowired
	SlotRepository slots;

	@Autowired
	AssignmentRepository assignments;

	@Autowired
	Notifications notifications;

	@Autowired
	CoverRequestService covers;

	// The week of a test: its Wednesday and Thursday, both in the future
	private record Week(String iso, LocalDate wednesday, LocalDate thursday) {
	}

	private static Week nextWeek() {
		return weekAhead(NEXT_WEEK.getAndIncrement());
	}

	private static Week weekAhead(int weeks) {
		LocalDate monday = LocalDate.now(PiqueteService.LISBON)
				.with(TemporalAdjusters.previousOrSame(java.time.DayOfWeek.MONDAY))
				.plusWeeks(weeks);
		String iso = "%d-W%02d".formatted(monday.get(IsoFields.WEEK_BASED_YEAR),
				monday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		return new Week(iso, monday.plusDays(2), monday.plusDays(3));
	}

	private static String at(LocalDate day, String time) {
		return ZonedDateTime.of(day, LocalTime.parse(time), PiqueteService.LISBON).toOffsetDateTime().toString();
	}

	private static Instant instant(LocalDate day, String time) {
		return ZonedDateTime.of(day, LocalTime.parse(time), PiqueteService.LISBON).toInstant();
	}

	/** A shift as the PWA sends it: from and to on that day, a crew, and who is on it as "ROLE:memberId". */
	private static String shift(String key, UUID id, LocalDate day, String from, String to, String crew,
			String... assigned) {
		String members = java.util.Arrays.stream(assigned)
				.map(each -> each.split(":"))
				.map(parts -> "{\"role\":\"%s\",\"memberId\":\"%s\"}".formatted(parts[0], parts[1]))
				.collect(Collectors.joining(","));
		return """
				{"key":"%s","id":%s,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s","crew":%s,"assigned":[%s]}"""
				.formatted(key, id == null ? "null" : "\"" + id + "\"", day, at(day, from), at(day, to), crew, members);
	}

	private static String crew(int crewChiefs, int drivers, int crewMembers) {
		return """
				[{"role":"CREW_CHIEF","count":%d},{"role":"DRIVER","count":%d},{"role":"CREW_MEMBER","count":%d}]"""
				.formatted(crewChiefs, drivers, crewMembers);
	}

	private static String week(Week week, String... shifts) {
		return "{\"week\":\"%s\",\"shifts\":[%s]}".formatted(week.iso(), String.join(",", shifts));
	}

	private static MockHttpServletRequestBuilder publishAs(String token, String body) {
		return post("/api/v1/schedule-publications").contentType(MediaType.APPLICATION_JSON).content(body)
				.header(HttpHeaders.AUTHORIZATION, token);
	}

	/** Sends the week and returns the publication's ID. */
	private UUID publish(String body) throws Exception {
		String response = mockMvc.perform(publishAs(MockTokens.supervisor(), body))
				.andExpect(status().isAccepted())
				.andExpect(header().string(HttpHeaders.LOCATION,
						org.hamcrest.Matchers.startsWith("/api/v1/schedule-publications/")))
				.andReturn().getResponse().getContentAsString();
		return UUID.fromString(objectMapper.readTree(response).path("id").asString());
	}

	private JsonNode publication(UUID id) throws Exception {
		return objectMapper.readTree(mockMvc.perform(get("/api/v1/schedule-publications/" + id)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString());
	}

	private JsonNode published(UUID id, String status) {
		return await().atMost(Duration.ofSeconds(15)).until(() -> publication(id),
				body -> body.path("status").asString().equals(status));
	}

	/** The publication's assignments, by the member on each. */
	private Map<UUID, UUID> assignmentsOf(UUID publicationId) {
		return jdbc.query("SELECT id, member_id FROM assignment WHERE publication_id = ?",
				(row, n) -> Map.entry(UUID.fromString(row.getString("member_id")), UUID.fromString(row.getString("id"))),
				publicationId).stream().collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
	}

	/** The worker's answer for an assignment, through the broker. */
	private void answer(UUID assignmentId, String result, String... rules) {
		String violated = java.util.Arrays.stream(rules).map(code -> "\"" + code + "\"").collect(Collectors.joining(","));
		String body = """
				{"eventId":"%s","type":"AvaliacaoConcluida","schemaVersion":1,"occurredAt":"%s","traceId":"%s",
				 "requestEventId":"%s","assignmentId":"%s","result":"%s","violatedRules":[%s],"engineVersion":"REGRAS_V1"}
				""".formatted(UUID.randomUUID(), Instant.now(), UUID.randomUUID(), UUID.randomUUID(), assignmentId,
				result, violated);
		MessageProperties properties = new MessageProperties();
		properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
		rabbitTemplate.send("escala.events", "avaliacao.concluida",
				new Message(body.getBytes(StandardCharsets.UTF_8), properties));
	}

	private void everyoneEligible(UUID publicationId) {
		assignmentsOf(publicationId).values().forEach(assignment -> answer(assignment, "ELIGIBLE"));
	}

	/** A new member on the active roster, registered by the admin. */
	private UUID member(String name) throws Exception {
		String body = """
				{"fullName":"%s","rank":"FIREFIGHTER_1ST_CLASS","serviceType":"PROFESSIONAL","rosterStatus":"ACTIVE_ROSTER","withinAgeLimit":true,
				 "contact":null,"functions":["CREW_CHIEF","DRIVER","CREW_MEMBER"],
				 "licences":[{"licenceClass":"C","expiresOn":"2030-06-30"}],"certifications":[]}
				""".formatted(name);
		String response = mockMvc.perform(post("/api/v1/members").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return UUID.fromString(objectMapper.readTree(response).path("id").asString());
	}

	/** The member's notifications, newest first, as "TYPE" or "TYPE shiftCount". */
	private List<JsonNode> notificationsOf(UUID memberId) throws Exception {
		JsonNode list = objectMapper.readTree(mockMvc.perform(get("/api/v1/notifications")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(memberId, "MEMBER")))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString());
		List<JsonNode> each = new ArrayList<>();
		list.forEach(each::add);
		return each;
	}

	private List<String> typesOf(UUID memberId) throws Exception {
		return notificationsOf(memberId).stream().map(each -> each.path("type").asString()).toList();
	}

	private JsonNode weekAsMembersSeeIt(Week week) throws Exception {
		return objectMapper.readTree(mockMvc.perform(get("/api/v1/piquetes").param("week", week.iso())
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString());
	}

	private UUID onlyShiftId(Week week, LocalDate day) throws Exception {
		for (JsonNode piquete : weekAsMembersSeeIt(week)) {
			if (piquete.path("dutyDate").asString().equals(day.toString())) {
				return UUID.fromString(piquete.path("id").asString());
			}
		}
		throw new AssertionError("no shift on " + day);
	}

	@Test
	@DisplayName("TC-SCRUM-66-01 a week with no conflicts is published once every member is checked, and every member with a shift is notified")
	void aWeekWithNoConflictsIsPublishedAndItsMembersNotified() throws Exception {
		Week week = nextWeek();
		UUID chief = member("Ana Chefe");
		UUID crewMember = member("Bruno Equipa");
		UUID driver = member("Carla Condutora");
		UUID id = publish(week(week,
				shift("new-1", null, week.wednesday(), "08:00", "20:00", crew(1, 0, 1),
						"CREW_CHIEF:" + chief, "CREW_MEMBER:" + crewMember),
				shift("new-2", null, week.thursday(), "08:00", "20:00", crew(0, 1, 0), "DRIVER:" + driver)));

		// While the members are checked, nothing changes for anyone
		assertThat(publication(id).path("status").asString()).isEqualTo("CHECKING");
		assertThat(weekAsMembersSeeIt(week)).isEmpty();
		assertThat(assignmentsOf(id)).containsOnlyKeys(chief, crewMember, driver);

		everyoneEligible(id);
		assertThat(published(id, "PUBLISHED").path("conflicts")).isEmpty();

		JsonNode shifts = weekAsMembersSeeIt(week);
		assertThat(shifts).hasSize(2);
		List<String> holders = new ArrayList<>();
		List<String> names = new ArrayList<>();
		shifts.forEach(piquete -> piquete.path("slots").forEach(slot -> {
			assertThat(slot.path("status").asString()).isEqualTo("FILLED");
			holders.add(slot.path("memberId").asString());
			names.add(slot.path("memberId").asString() + " " + slot.path("memberName").asString());
		}));
		assertThat(holders).containsExactlyInAnyOrder(chief.toString(), crewMember.toString(), driver.toString());
		assertThat(names).containsExactlyInAnyOrder(chief + " Ana Chefe", crewMember + " Bruno Equipa",
				driver + " Carla Condutora");

		for (UUID member : List.of(chief, crewMember, driver)) {
			List<JsonNode> told = notificationsOf(member);
			assertThat(told).hasSize(1);
			assertThat(told.getFirst().path("type").asString()).isEqualTo("WEEKLY_SCHEDULE_PUBLISHED");
			assertThat(told.getFirst().path("week").asString()).isEqualTo(week.iso());
			assertThat(told.getFirst().path("shiftCount").asInt()).isEqualTo(1);
			assertThat(told.getFirst().path("read").asBoolean()).isFalse();
		}
		mockMvc.perform(get("/api/v1/notifications").header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$").isEmpty());
	}

	@Test
	@DisplayName("TC-SCRUM-66-02 a week with a conflict is not published: the conflicts are listed with their rules and nothing changes")
	void aWeekWithAConflictIsBlockedWithItsConflicts() throws Exception {
		Week week = nextWeek();
		UUID refused = member("Diana Ocupada");
		UUID fine = member("Eduardo Livre");
		UUID id = publish(week(week,
				shift("wed", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 2),
						"CREW_MEMBER:" + refused, "CREW_MEMBER:" + fine),
				shift("thu", null, week.thursday(), "08:00", "20:00", crew(0, 0, 1))));

		// The shift with nobody on it is a conflict too, and the worker refuses one member (RN05)
		Map<UUID, UUID> assignments = assignmentsOf(id);
		answer(assignments.get(refused), "INELIGIBLE", "RN05");
		answer(assignments.get(fine), "ELIGIBLE");

		JsonNode conflicts = published(id, "BLOCKED").path("conflicts");
		assertThat(conflicts).hasSize(2);
		assertThat(conflicts.get(0).path("type").asString()).isEqualTo("EMPTY_SHIFT");
		assertThat(conflicts.get(0).path("shiftKey").asString()).isEqualTo("thu");
		assertThat(conflicts.get(0).path("dutyDate").asString()).isEqualTo(week.thursday().toString());
		assertThat(conflicts.get(1).path("type").asString()).isEqualTo("INELIGIBLE");
		assertThat(conflicts.get(1).path("shiftKey").asString()).isEqualTo("wed");
		assertThat(conflicts.get(1).path("memberId").asString()).isEqualTo(refused.toString());
		assertThat(conflicts.get(1).path("role").asString()).isEqualTo("CREW_MEMBER");
		assertThat(conflicts.get(1).path("rules").get(0).asString()).isEqualTo("RN05");

		assertThat(weekAsMembersSeeIt(week)).isEmpty();
		assertThat(notificationsOf(refused)).isEmpty();
		assertThat(notificationsOf(fine)).isEmpty();
		assertThat(jdbc.queryForList("SELECT DISTINCT status FROM assignment WHERE publication_id = ?", String.class, id))
				.containsExactly("CANCELLED");
	}

	@Test
	@DisplayName("TC-SCRUM-66-02 a week whose only problem is a shift with nobody on it is blocked at once, without checks")
	void aWeekWithOnlyAnEmptyShiftIsBlockedAtOnce() throws Exception {
		Week week = nextWeek();
		mockMvc.perform(publishAs(MockTokens.supervisor(),
						week(week, shift("empty", null, week.wednesday(), "08:00", "20:00", crew(1, 1, 0)))))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.status").value("BLOCKED"))
				.andExpect(jsonPath("$.conflicts[0].type").value("EMPTY_SHIFT"))
				.andExpect(jsonPath("$.conflicts[0].shiftKey").value("empty"));
		assertThat(weekAsMembersSeeIt(week)).isEmpty();
	}

	@Test
	@DisplayName("A shift short of people is published: covers fill it later")
	void aShortShiftIsPublished() throws Exception {
		Week week = nextWeek();
		UUID alone = member("Fernanda Sozinha");
		UUID id = publish(week(week,
				shift("short", null, week.wednesday(), "08:00", "20:00", crew(1, 1, 2), "DRIVER:" + alone)));
		everyoneEligible(id);
		published(id, "PUBLISHED");

		JsonNode slots = weekAsMembersSeeIt(week).get(0).path("slots");
		assertThat(slots).hasSize(4);
		List<String> statuses = new ArrayList<>();
		slots.forEach(slot -> statuses.add(slot.path("status").asString()));
		assertThat(statuses).containsExactlyInAnyOrder("FILLED", "OPEN", "OPEN", "OPEN");
	}

	@Test
	@DisplayName("Each member on a shift is checked with their other shifts of the week and their unavailabilities (ADR 0008)")
	void eachCheckCarriesTheMembersOtherShiftsAndUnavailabilities() throws Exception {
		Week week = nextWeek();
		UUID twice = member("Gil Duplo");
		mockMvc.perform(post("/api/v1/unavailabilities").header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(twice, "MEMBER"))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"startsAt\":\"%s\",\"endsAt\":\"%s\"}".formatted(at(week.wednesday(), "12:00"),
								at(week.wednesday(), "13:00"))))
				.andExpect(status().isCreated());
		UUID id = publish(week(week,
				shift("a", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + twice),
				shift("b", null, week.wednesday(), "14:00", "22:00", crew(0, 0, 1), "CREW_MEMBER:" + twice)));

		assertThat(jdbc.queryForObject("SELECT count(*) FROM assignment WHERE publication_id = ? AND member_id = ?",
				Long.class, id, twice)).isEqualTo(2);
		List<JsonNode> pedidos = jdbc.queryForList(
						"SELECT payload FROM outbox_event WHERE routing_key = 'avaliacao.pedida' AND payload LIKE ?",
						String.class, "%" + twice + "%").stream()
				.map(objectMapper::readTree)
				.toList();
		assertThat(pedidos).hasSize(2);
		for (JsonNode pedido : pedidos) {
			JsonNode candidate = pedido.path("candidate");
			assertThat(candidate.path("inActiveRoster").asBoolean()).isTrue();
			assertThat(candidate.path("otherAssignments")).hasSize(1);
			assertThat(candidate.path("unavailabilities")).hasSize(1);
			assertThat(candidate.path("unavailabilities").get(0).path("start").asString())
					.isEqualTo(instant(week.wednesday(), "12:00").toString());
			// The rest owed after a shift depends on its period (RN07, SCRUM-160)
			assertThat(pedido.path("slot").path("period").asString()).isIn("DAY", "NIGHT");
			assertThat(candidate.path("otherAssignments").get(0).path("period").asString()).isIn("DAY", "NIGHT");
			assertThat(Contracts.eventErrors("avaliacao-pedida.schema.json", pedido.toString())).as(pedido.toString())
					.isEmpty();
		}
	}

	/** Publishes the week and waits until every member on it is checked and it is published. */
	private void publishedAfterChecks(String body) throws Exception {
		UUID id = publish(body);
		everyoneEligible(id);
		published(id, "PUBLISHED");
	}

	@Test
	@DisplayName("A later publication tells only the members whose own shifts changed: added, removed or times changed")
	void aLaterPublicationTellsOnlyTheMembersItChangesFor() throws Exception {
		Week week = nextWeek();
		UUID stays = member("Helena Fica");
		UUID removed = member("Ivo Sai");
		UUID untouched = member("Joana Igual");
		UUID added = member("Luis Entra");
		publishedAfterChecks(week(week,
				shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 2),
						"CREW_MEMBER:" + stays, "CREW_MEMBER:" + removed),
				shift("t", null, week.thursday(), "08:00", "20:00", crew(0, 0, 2), "CREW_MEMBER:" + untouched)));
		UUID wednesday = onlyShiftId(week, week.wednesday());
		UUID thursday = onlyShiftId(week, week.thursday());

		// Wednesday now starts at 09:00 without Ivo; Luis joins Joana on Thursday
		publishedAfterChecks(week(week,
				shift("w", wednesday, week.wednesday(), "09:00", "20:00", crew(0, 0, 2), "CREW_MEMBER:" + stays),
				shift("t", thursday, week.thursday(), "08:00", "20:00", crew(0, 0, 2),
						"CREW_MEMBER:" + untouched, "CREW_MEMBER:" + added)));

		assertThat(Map.of("stays", typesOf(stays), "removed", typesOf(removed), "added", typesOf(added),
				"untouched", typesOf(untouched))).isEqualTo(Map.of(
						"stays", List.of("SHIFT_TIMES_CHANGED", "WEEKLY_SCHEDULE_PUBLISHED"),
						"removed", List.of("REMOVED_FROM_SHIFT", "WEEKLY_SCHEDULE_PUBLISHED"),
						"added", List.of("ADDED_TO_SHIFT"),
						"untouched", List.of("WEEKLY_SCHEDULE_PUBLISHED")));
		JsonNode changed = notificationsOf(stays).getFirst();
		assertThat(List.of(changed.path("shiftId").asString(), changed.path("previousStartsAt").asString(),
				changed.path("startsAt").asString())).containsExactly(wednesday.toString(),
						instant(week.wednesday(), "08:00").toString(), instant(week.wednesday(), "09:00").toString());
	}

	@Test
	@DisplayName("A later publication that deletes a shift tells its members it is cancelled, and nobody else")
	void aDeletedShiftIsCancelledForItsMembers() throws Exception {
		Week week = nextWeek();
		UUID stays = member("Paula Fica");
		UUID first = member("Quim Quinta");
		UUID second = member("Sara Quinta");
		publishedAfterChecks(week(week,
				shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + stays),
				shift("t", null, week.thursday(), "08:00", "20:00", crew(0, 0, 2),
						"CREW_MEMBER:" + first, "CREW_MEMBER:" + second)));
		UUID wednesday = onlyShiftId(week, week.wednesday());

		// Thursday is deleted; Wednesday is sent as it was
		publishedAfterChecks(week(week,
				shift("w", wednesday, week.wednesday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + stays)));

		assertThat(Map.of("stays", typesOf(stays), "first", typesOf(first), "second", typesOf(second)))
				.isEqualTo(Map.of(
						"stays", List.of("WEEKLY_SCHEDULE_PUBLISHED"),
						"first", List.of("SHIFT_CANCELLED", "WEEKLY_SCHEDULE_PUBLISHED"),
						"second", List.of("SHIFT_CANCELLED", "WEEKLY_SCHEDULE_PUBLISHED")));
		assertThat(weekAsMembersSeeIt(week)).hasSize(1);
	}

	@Test
	@DisplayName("TC-SCRUM-203-06, 07 a published week stays when the minimum rest and the volunteer shift limit change; publishing it again checks with the new ones and shows the conflicts")
	void aPublishedWeekStaysWhenTheRestChanges() throws Exception {
		// Not the next week of the others: with one more, the last would be past the 6 months of an unavailability
		Week week = weekAhead(3);
		UUID someone = member("Tiago Descanso");
		publishedAfterChecks(week(week,
				shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + someone)));
		JsonNode before = weekAsMembersSeeIt(week);
		try {
			restAfterADayShiftAndVolunteerLimit(36, 10);
			assertThat(weekAsMembersSeeIt(week)).isEqualTo(before);

			UUID again = publish(week(week, shift("w", onlyShiftId(week, week.wednesday()), week.wednesday(), "08:00", "20:00",
					crew(0, 0, 1), "CREW_MEMBER:" + someone)));
			UUID check = assignmentsOf(again).get(someone);
			JsonNode pedido = objectMapper.readTree(jdbc.queryForObject("SELECT payload FROM outbox_event "
					+ "WHERE routing_key = 'avaliacao.pedida' AND payload LIKE ?", String.class, "%" + check + "%"));
			assertThat(pedido.path("minimumRest").path("afterDayShift").asInt()).isEqualTo(36);
			assertThat(pedido.path("volunteerShiftLimit").asInt()).isEqualTo(10);
			answer(check, "INELIGIBLE", "RN07");

			JsonNode conflicts = published(again, "BLOCKED").path("conflicts");
			assertThat(conflicts).hasSize(1);
			assertThat(conflicts.get(0).path("rules").get(0).asString()).isEqualTo("RN07");
			assertThat(weekAsMembersSeeIt(week)).isEqualTo(before);
		}
		finally {
			restAfterADayShiftAndVolunteerLimit(24, 12);
		}
	}

	private void restAfterADayShiftAndVolunteerLimit(int rest, int shorterThan) throws Exception {
		mockMvc.perform(put("/api/v1/hour-limits").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON)
						.content("""
								{"weeklyHours":{"professional":40,"volunteer":24},"extraHours":{"professional":10,"volunteer":8},
								 "minimumRest":{"afterVolunteerShift":11,"afterShortShift":11,"afterDayShift":%d,"afterNightShift":48,"afterFullDayShift":72},
								 "volunteerShift":{"shorterThan":%d}}
								""".formatted(rest, shorterThan)))
				.andExpect(status().isOk());
	}

	@Test
	@DisplayName("A member reads only their own notifications and marks them read")
	void aMemberMarksTheirNotificationsRead() throws Exception {
		Week week = nextWeek();
		UUID reader = member("Marta Le");
		UUID id = publish(week(week,
				shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + reader)));
		everyoneEligible(id);
		published(id, "PUBLISHED");

		mockMvc.perform(post("/api/v1/notifications/read").header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isNoContent());
		assertThat(notificationsOf(reader).getFirst().path("read").asBoolean()).isFalse();
		mockMvc.perform(post("/api/v1/notifications/read")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(reader, "MEMBER")))
				.andExpect(status().isNoContent());
		assertThat(notificationsOf(reader).getFirst().path("read").asBoolean()).isTrue();
		mockMvc.perform(get("/api/v1/notifications")).andExpect(status().isUnauthorized());
	}

	@Test
	@DisplayName("A member marks one of their own notifications read, and not someone else's")
	void aMemberMarksOneNotificationRead() throws Exception {
		Week week = nextWeek();
		UUID reader = member("Rita Uma");
		UUID id = publish(week(week,
				shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + reader)));
		everyoneEligible(id);
		published(id, "PUBLISHED");
		String notification = notificationsOf(reader).getFirst().path("id").asString();

		mockMvc.perform(post("/api/v1/notifications/{id}/read", notification)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isNotFound());
		assertThat(notificationsOf(reader).getFirst().path("read").asBoolean()).isFalse();
		for (int time = 0; time < 2; time++) {
			mockMvc.perform(post("/api/v1/notifications/{id}/read", notification)
							.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(reader, "MEMBER")))
					.andExpect(status().isNoContent());
		}
		assertThat(notificationsOf(reader).getFirst().path("read").asBoolean()).isTrue();
		mockMvc.perform(post("/api/v1/notifications/{id}/read", notification)).andExpect(status().isUnauthorized());
	}

	@Test
	@DisplayName("A publication of the same week while one is checked supersedes it, and the late answers change nothing")
	void aNewPublicationSupersedesOneStillChecking() throws Exception {
		Week week = nextWeek();
		UUID someone = member("Nuno Primeiro");
		UUID older = publish(week(week,
				shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + someone)));
		UUID newer = publish(week(week,
				shift("w", null, week.wednesday(), "10:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + someone)));
		assertThat(publication(older).path("status").asString()).isEqualTo("SUPERSEDED");

		everyoneEligible(older);
		everyoneEligible(newer);
		published(newer, "PUBLISHED");
		assertThat(publication(older).path("status").asString()).isEqualTo("SUPERSEDED");
		JsonNode shifts = weekAsMembersSeeIt(week);
		assertThat(shifts).hasSize(1);
		assertThat(shifts.get(0).path("startsAt").asString()).isEqualTo(instant(week.wednesday(), "10:00").toString());
	}

	@Test
	@DisplayName("An invalid week is refused with a code per field, and nothing is checked")
	void anInvalidWeekIsRefused() throws Exception {
		Week week = nextWeek();
		UUID someone = member("Olga Invalida");
		Week other = nextWeek();
		mockMvc.perform(publishAs(MockTokens.supervisor(), week(week,
						shift("a", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 1),
								"CREW_MEMBER:" + someone, "CREW_MEMBER:" + UUID.randomUUID()),
						shift("a", UUID.randomUUID(), other.wednesday(), "08:00", "20:00", crew(0, 1, 0),
								"CREW_MEMBER:" + someone))))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[?(@.field == 'shifts[0].assigned[1].memberId')].code").value("unknown_member"))
				.andExpect(jsonPath("$.errors[?(@.field == 'shifts[1].key')].code").value("duplicate"))
				.andExpect(jsonPath("$.errors[?(@.field == 'shifts[1].dutyDate')].code").value("not_in_week"))
				.andExpect(jsonPath("$.errors[?(@.field == 'shifts[1].id')].code").value("unknown_shift"))
				.andExpect(jsonPath("$.errors[?(@.field == 'shifts[1].assigned[0].role')].code").value("too_many"));
		mockMvc.perform(publishAs(MockTokens.supervisor(), "{\"week\":\"2026-W99\",\"shifts\":[]}"))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].field").value("week"));
		assertThat(jdbc.queryForObject("SELECT count(*) FROM week_publication WHERE week = ?", Long.class, week.iso()))
				.isZero();
	}

	@Test
	@DisplayName("SCRUM-202 who the supervisor saw on each shift is checked too: each shift once, and a role and a member for each person")
	void whoTheSupervisorSawIsChecked() throws Exception {
		Week week = nextWeek();
		UUID twice = UUID.randomUUID();
		mockMvc.perform(publishAs(MockTokens.supervisor(), """
						{"week":"%s","shifts":[],"seen":[{"assigned":[]},{"shiftId":"%s","assigned":[]},
						 {"shiftId":"%s","assigned":[]},{"shiftId":"%s"},{"shiftId":"%s","assigned":[{"role":"DRIVER"}]},
						 {"shiftId":"%s","assigned":[{"memberId":"%s"}]}]}"""
						.formatted(week.iso(), twice, twice, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
								UUID.randomUUID())))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.length()").value(5))
				.andExpect(jsonPath("$.errors[?(@.field == 'seen[0].shiftId')].code").value("required"))
				.andExpect(jsonPath("$.errors[?(@.field == 'seen[2].shiftId')].code").value("duplicate"))
				.andExpect(jsonPath("$.errors[?(@.field == 'seen[3].assigned')].code").value("required"))
				.andExpect(jsonPath("$.errors[?(@.field == 'seen[4].assigned')].code").value("invalid"))
				.andExpect(jsonPath("$.errors[?(@.field == 'seen[5].assigned')].code").value("invalid"));
	}

	@Test
	@DisplayName("Only the supervisor publishes a week and follows its checks")
	void onlyTheSupervisorPublishes() throws Exception {
		Week week = nextWeek();
		String body = week(week);
		mockMvc.perform(publishAs(MockTokens.member(), body)).andExpect(status().isForbidden());
		mockMvc.perform(publishAs(MockTokens.admin(), body)).andExpect(status().isForbidden());
		mockMvc.perform(post("/api/v1/schedule-publications").contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isUnauthorized());
		UUID id = publish(body);
		mockMvc.perform(get("/api/v1/schedule-publications/" + id).header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isForbidden());
		mockMvc.perform(get("/api/v1/schedule-publications/" + UUID.randomUUID())
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isNotFound());
	}

	@Test
	@DisplayName("TC-SCRUM-73-06 a member asked to cover a slot who is then published on another shift at the same time is no longer asked (ON_DUTY)")
	void aPublishedShiftWithdrawsACoverOfferAtTheSameTime() throws Exception {
		Week week = nextWeek();
		UUID holder = member("Rui Turno");
		UUID asked = member("Tania Convidada");
		publishedAfterChecks(week(week,
				shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 1, 0), "DRIVER:" + holder)));
		UUID wednesday = onlyShiftId(week, week.wednesday());
		UUID slot = jdbc.queryForObject("SELECT id FROM slot WHERE piquete_id = ?", UUID.class, wednesday);
		// Tania was asked to cover Wednesday's driver (as SCRUM-72 does when the holder can't come)
		UUID cover = UUID.randomUUID();
		UUID offer = UUID.randomUUID();
		jdbc.update("INSERT INTO cover_request (id, slot_id, piquete_id, role, starts_at, ends_at, vacated_member_id, "
				+ "reason, status, opened_at) VALUES (?, ?, ?, 'DRIVER', ?, ?, ?, 'CANNOT_COME', 'OPEN', now())", cover,
				slot, wednesday, java.sql.Timestamp.from(instant(week.wednesday(), "08:00")),
				java.sql.Timestamp.from(instant(week.wednesday(), "20:00")), holder);
		jdbc.update("INSERT INTO cover_offer (id, cover_request_id, member_id, status, evaluation_state, result, "
				+ "created_at, evaluated_at, offered_at) VALUES (?, ?, ?, 'OFFERED', 'EVALUATED', 'ELIGIBLE', now(), now(), now())",
				offer, cover, asked);

		// The week is published again with Tania on another shift that day, from 10:00 to 14:00
		publishedAfterChecks(week(week,
				shift("w", wednesday, week.wednesday(), "08:00", "20:00", crew(0, 1, 0), "DRIVER:" + holder),
				shift("w2", null, week.wednesday(), "10:00", "14:00", crew(0, 1, 0), "DRIVER:" + asked)));

		assertThat(jdbc.queryForMap("SELECT status, withdrawn_reason FROM cover_offer WHERE id = ?", offer))
				.containsEntry("status", "NOT_OFFERED").containsEntry("withdrawn_reason", "ON_DUTY");
	}

	// A member sent on a slot of the role that requires TAS
	private static String withTas(String role, UUID memberId) {
		return "{\"role\":\"%s\",\"memberId\":\"%s\",\"requiresTas\":true}".formatted(role, memberId);
	}

	private static String tasShift(String key, LocalDate day, String crew, String... assigned) {
		return """
				{"key":"%s","id":null,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s","crew":%s,"assigned":[%s]}"""
				.formatted(key, day, at(day, "08:00"), at(day, "20:00"), crew, String.join(",", assigned));
	}

	private static final String ONE_DRIVER_WITH_TAS_ONE_WITHOUT = """
			[{"role":"DRIVER","count":1,"requiresTas":true},{"role":"DRIVER","count":1}]""";

	@Test
	@DisplayName("TC-SCRUM-168-01 a published shift keeps which slots require TAS, and the member on one is checked for it")
	void aSlotThatRequiresTasIsPublishedAndItsMemberCheckedForIt() throws Exception {
		Week week = nextWeek();
		UUID ambulance = member("Hugo Ambulancia");
		UUID engine = member("Ines Autotanque");
		UUID id = publish(week(week, tasShift("tas", week.wednesday(), ONE_DRIVER_WITH_TAS_ONE_WITHOUT,
				withTas("DRIVER", ambulance), "{\"role\":\"DRIVER\",\"memberId\":\"%s\"}".formatted(engine))));

		Map<UUID, UUID> assignments = assignmentsOf(id);
		JsonNode onTas = objectMapper.readTree(jdbc.queryForObject(
				"SELECT payload FROM outbox_event WHERE routing_key = 'avaliacao.pedida' AND payload LIKE ?", String.class,
				"%\"assignmentId\":\"" + assignments.get(ambulance) + "\"%"));
		JsonNode onOther = objectMapper.readTree(jdbc.queryForObject(
				"SELECT payload FROM outbox_event WHERE routing_key = 'avaliacao.pedida' AND payload LIKE ?", String.class,
				"%\"assignmentId\":\"" + assignments.get(engine) + "\"%"));
		assertThat(onTas.path("slot").path("requiredCertification").asString()).isEqualTo("TAS");
		assertThat(onOther.path("slot").path("requiredCertification").isNull()).isTrue();

		everyoneEligible(id);
		published(id, "PUBLISHED");
		Map<String, Boolean> requiresTasOf = new java.util.HashMap<>();
		weekAsMembersSeeIt(week).get(0).path("slots").forEach(slot ->
				requiresTasOf.put(slot.path("memberId").asString(), slot.path("requiresTas").asBoolean()));
		assertThat(requiresTasOf).containsEntry(ambulance.toString(), true).containsEntry(engine.toString(), false);
	}

	@Test
	@DisplayName("TC-SCRUM-168-02 a member the worker refuses for an expired TAS blocks the week with RN02")
	void aMemberWithoutAValidTasBlocksTheWeek() throws Exception {
		Week week = nextWeek();
		UUID expired = member("Joana Caducada");
		UUID id = publish(week(week, tasShift("tas", week.wednesday(), ONE_DRIVER_WITH_TAS_ONE_WITHOUT,
				withTas("DRIVER", expired))));
		answer(assignmentsOf(id).get(expired), "INELIGIBLE", "RN02");

		JsonNode conflicts = published(id, "BLOCKED").path("conflicts");
		assertThat(conflicts).hasSize(1);
		assertThat(conflicts.get(0).path("memberId").asString()).isEqualTo(expired.toString());
		assertThat(conflicts.get(0).path("rules").get(0).asString()).isEqualTo("RN02");
	}

	@Test
	@DisplayName("TC-SCRUM-168-07 more members on the slots that require TAS than the crew has is refused, and so is a repeated group")
	void theSlotsThatRequireTasAreCountedApart() throws Exception {
		Week week = nextWeek();
		UUID first = member("Luis Primeiro");
		UUID second = member("Maria Segunda");
		mockMvc.perform(publishAs(MockTokens.supervisor(), week(week, tasShift("tas", week.wednesday(),
						ONE_DRIVER_WITH_TAS_ONE_WITHOUT, withTas("DRIVER", first), withTas("DRIVER", second)))))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].field").value("shifts[0].assigned[1].role"))
				.andExpect(jsonPath("$.errors[0].code").value("too_many"));

		mockMvc.perform(publishAs(MockTokens.supervisor(), week(week, tasShift("tas", week.wednesday(), """
						[{"role":"DRIVER","count":1,"requiresTas":true},{"role":"DRIVER","count":1,"requiresTas":true}]""",
						withTas("DRIVER", first)))))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].field").value("shifts[0].crew"))
				.andExpect(jsonPath("$.errors[0].code").value("duplicate"));
	}

	@Test
	@DisplayName("TC-SCRUM-178 a published slot keeps the shift's real start, so the presence question and the unanswered deadline run")
	void aPublishedSlotKeepsTheShiftStart() throws Exception {
		Week week = nextWeek();
		UUID holder = member("Vera Presente");
		publishedAfterChecks(week(week,
				shift("w", null, week.wednesday(), "20:00", "23:00", crew(0, 0, 1), "CREW_MEMBER:" + holder)));
		UUID wednesday = onlyShiftId(week, week.wednesday());
		// The shift's Europe/Lisbon instant (ADR 0012)
		assertThat(startsOf(wednesday)).containsExactly(instant(week.wednesday(), "20:00"));

		// A later publication that moves the shift keeps that new start on the same slot
		publishedAfterChecks(week(week,
				shift("w", wednesday, week.wednesday(), "21:00", "23:00", crew(0, 0, 1), "CREW_MEMBER:" + holder)));
		Instant start = instant(week.wednesday(), "21:00");
		assertThat(startsOf(wednesday)).containsExactly(start);

		assertThat(confirmationsAt(start.minus(Duration.ofHours(24)).minusSeconds(1)).dispatchDuePrompts()).isEmpty();
		List<PresencePrompt> prompts = confirmationsAt(start.minus(Duration.ofHours(24))).dispatchDuePrompts();
		assertThat(prompts).hasSize(1);
		assertThat(prompts.get(0).shiftStartsAt()).isEqualTo(start);
		assertThat(prompts.get(0).message())
				.isEqualTo("Confirm your shift tomorrow at 21:00: I'm coming / I can't come");
		assertThat(typesOf(holder)).contains("SHIFT_CONFIRMATION_REQUESTED");

		UUID slotId = prompts.get(0).slotId();
		assertThat(confirmationsAt(start.minus(Duration.ofHours(4)).minusSeconds(1)).expireUnanswered()).isEmpty();
		assertThat(slots.findById(slotId).orElseThrow().getStatus()).isEqualTo(SlotStatus.FILLED);

		assertThat(confirmationsAt(start.minus(Duration.ofHours(4))).expireUnanswered()).containsExactly(slotId);
		Slot opened = slots.findById(slotId).orElseThrow();
		assertThat(opened.getStatus()).isEqualTo(SlotStatus.OPEN);
		assertThat(opened.getPresenceStatus()).isEqualTo(PresenceStatus.NO_ANSWER);
		assertThat(typesOf(holder)).contains("SHIFT_CONFIRMATION_EXPIRED");
	}

	@Test
	@DisplayName("TC-SCRUM-218-05 a week published again: who left a shift or had it cancelled is not asked about it, nor told that they come to it")
	void aLaterPublicationWithdrawsTheConfirmationsOfWhoLeft() throws Exception {
		Week week = nextWeek();
		UUID leaves = member("Nuno Sai");
		UUID cancelled = member("Pedro Quinta");
		publishedAfterChecks(week(week,
				shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + leaves),
				shift("t", null, week.thursday(), "08:00", "20:00", crew(0, 0, 1), "CREW_MEMBER:" + cancelled)));
		UUID wednesday = onlyShiftId(week, week.wednesday());
		confirmationsAt(instant(week.wednesday(), "00:00")).dispatchDuePrompts();
		confirmationsAt(instant(week.thursday(), "00:00")).dispatchDuePrompts();
		saysTheyCome(cancelled);
		assertThat(confirmationsOf(leaves)).containsExactly(slotOf(leaves) + " asked");
		assertThat(confirmationsOf(cancelled)).containsExactly(slotOf(cancelled) + " COMING");

		publishedAfterChecks(week(week, shift("w", wednesday, week.wednesday(), "08:00", "20:00", crew(0, 0, 1),
				"CREW_MEMBER:" + member("Rita Entra"))));

		assertThat(typesOf(leaves)).containsExactly("REMOVED_FROM_SHIFT", "WEEKLY_SCHEDULE_PUBLISHED");
		assertThat(typesOf(cancelled)).containsExactly("SHIFT_CANCELLED", "WEEKLY_SCHEDULE_PUBLISHED");
	}

	@Test
	@DisplayName("TC-SCRUM-218-06 a week published again: who stays on the shift, on another slot, is asked for that one until it is answered")
	void whoStaysOnAnotherSlotIsAskedForThatOne() throws Exception {
		Week week = nextWeek();
		UUID leaves = member("Olga Sai");
		UUID stays = member("Sergio Fica");
		publishedAfterChecks(week(week, shift("w", null, week.wednesday(), "08:00", "20:00", crew(0, 0, 2),
				"CREW_MEMBER:" + leaves, "CREW_MEMBER:" + stays)));
		UUID wednesday = onlyShiftId(week, week.wednesday());
		confirmationsAt(instant(week.wednesday(), "00:00")).dispatchDuePrompts();
		String before = slotOf(stays);
		assertThat(confirmationsOf(stays)).containsExactly(before + " asked");

		// The slots, by ID, go to the members in the order sent: here who stays changes slot
		String arrives = "CREW_MEMBER:" + member("Teresa Entra");
		boolean onTheFirstSlot = UUID.fromString(before).compareTo(UUID.fromString(slotOf(leaves))) < 0;
		publishedAfterChecks(week(week, shift("w", wednesday, week.wednesday(), "08:00", "20:00", crew(0, 0, 2),
				onTheFirstSlot ? arrives : "CREW_MEMBER:" + stays, onTheFirstSlot ? "CREW_MEMBER:" + stays : arrives)));

		assertThat(slotOf(stays)).isNotEqualTo(before);
		assertThat(confirmationsOf(stays)).containsExactly(slotOf(stays) + " asked");
		// The slot does not say who answered, so an answer on a slot they were not asked about is not given as theirs
		saysTheyCome(stays);
		assertThat(confirmationsOf(stays)).isEmpty();
	}

	private String slotOf(UUID memberId) {
		return jdbc.queryForObject("SELECT slot_id FROM assignment WHERE member_id = ? AND status = 'CONFIRMED'",
				UUID.class, memberId).toString();
	}

	private void saysTheyCome(UUID memberId) throws Exception {
		mockMvc.perform(post("/api/v1/slots/" + slotOf(memberId) + "/presence")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(memberId, "MEMBER"))
						.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"COMING\"}"))
				.andExpect(status().isAccepted());
	}

	/** The member's confirmations, newest first: the slot, and "asked" or their answer. */
	private List<String> confirmationsOf(UUID memberId) throws Exception {
		return notificationsOf(memberId).stream()
				.filter(each -> "SHIFT_CONFIRMATION_REQUESTED".equals(each.path("type").asString()))
				.map(each -> each.path("slotId").asString("") + " " + each.path("presenceStatus").asString("asked"))
				.toList();
	}

	/** The start stored on each slot of the shift, as an instant. */
	private List<Instant> startsOf(UUID piqueteId) {
		return jdbc.query("SELECT shift_starts_at FROM slot WHERE piquete_id = ?",
				(row, n) -> row.getObject("shift_starts_at", OffsetDateTime.class).toInstant(), piqueteId);
	}

	/** The presence question and the unanswered deadline, as the scheduler runs them, at a fixed instant. */
	private ShiftConfirmationService confirmationsAt(Instant now) {
		return new ShiftConfirmationService(slots, assignments, notifications, Clock.fixed(now, ZoneOffset.UTC), 24,
				covers, 4);
	}

	@Test
	@DisplayName("TC-SCRUM-161-07 a published shift keeps the licence class its Driver role needs, and only its drivers are checked for it")
	void theDriverLicenceClassIsPublishedAndItsDriversCheckedForIt() throws Exception {
		Week week = nextWeek();
		UUID driver = member("Paulo Pesados");
		UUID crew = member("Rita Tripulante");
		String shift = """
				{"key":"c","id":null,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s","crew":%s,
				 "assigned":[{"role":"DRIVER","memberId":"%s"},{"role":"CREW_MEMBER","memberId":"%s"}],
				 "driverLicenceClass":"C"}"""
				.formatted(week.wednesday(), at(week.wednesday(), "08:00"), at(week.wednesday(), "20:00"),
						crew(0, 1, 1), driver, crew);
		UUID id = publish(week(week, shift));

		Map<UUID, UUID> assignments = assignmentsOf(id);
		JsonNode onDriver = objectMapper.readTree(jdbc.queryForObject(
				"SELECT payload FROM outbox_event WHERE routing_key = 'avaliacao.pedida' AND payload LIKE ?", String.class,
				"%\"assignmentId\":\"" + assignments.get(driver) + "\"%"));
		JsonNode onCrew = objectMapper.readTree(jdbc.queryForObject(
				"SELECT payload FROM outbox_event WHERE routing_key = 'avaliacao.pedida' AND payload LIKE ?", String.class,
				"%\"assignmentId\":\"" + assignments.get(crew) + "\"%"));
		assertThat(onDriver.path("slot").path("requiredLicenceClass").asString()).isEqualTo("C");
		assertThat(onCrew.path("slot").path("requiredLicenceClass").isNull()).isTrue();

		everyoneEligible(id);
		published(id, "PUBLISHED");
		assertThat(weekAsMembersSeeIt(week).get(0).path("driverLicenceClass").asString()).isEqualTo("C");
	}

	@Test
	@DisplayName("TC-SCRUM-161-02 a driver the worker refuses for the licence class blocks the week with RN03")
	void aDriverWithoutTheLicenceClassBlocksTheWeek() throws Exception {
		Week week = nextWeek();
		UUID driver = member("Sergio Ligeiros");
		String shift = """
				{"key":"c","id":null,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s","crew":%s,
				 "assigned":[{"role":"DRIVER","memberId":"%s"}],"driverLicenceClass":"C"}"""
				.formatted(week.wednesday(), at(week.wednesday(), "08:00"), at(week.wednesday(), "20:00"),
						crew(0, 1, 0), driver);
		UUID id = publish(week(week, shift));
		answer(assignmentsOf(id).get(driver), "INELIGIBLE", "RN03");

		JsonNode conflicts = published(id, "BLOCKED").path("conflicts");
		assertThat(conflicts).hasSize(1);
		assertThat(conflicts.get(0).path("rules").get(0).asString()).isEqualTo("RN03");
	}
}
