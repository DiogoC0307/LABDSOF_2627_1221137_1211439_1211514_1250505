package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.IsoFields;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.hibernate.resource.jdbc.spi.StatementInspector;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Opening a week reads the database as many times for a full week as for a week with one shift (SCRUM-190), and answers
 * the same shifts and places in the same order as when each shift's places were read one shift at a time.
 */
@SpringBootTest(properties = {
		"spring.rabbitmq.dynamic=true",
		"spring.jpa.properties.hibernate.session_factory.statement_inspector="
				+ "pt.isep.escala.escalaapi.piquete.WeekReadQueriesIT$Statements"
})
@AutoConfigureMockMvc
@Testcontainers
class WeekReadQueriesIT {

	private static final int SHIFTS_A_DAY = 3;

	private static final int PLACES = 5;

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	/** The statements Hibernate sends for the test's own thread, where MockMvc runs the request: never a scheduled job's. */
	public static class Statements implements StatementInspector {

		private static final ThreadLocal<List<String>> SENT = new ThreadLocal<>();

		@Override
		public String inspect(String sql) {
			if (SENT.get() != null) {
				SENT.get().add(sql);
			}
			return sql;
		}
	}

	@Autowired
	MockMvc mockMvc;

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	ObjectMapper objectMapper;

	@Test
	@DisplayName("TC-SCRUM-190-24 opening a week with 21 shifts reads the database as many times as one with 1 shift")
	void aFullWeekTakesAsManyQueriesAsAWeekWithOneShift() throws Exception {
		LocalDate one = LocalDate.parse("2032-03-01");
		LocalDate full = LocalDate.parse("2032-03-08");
		shift(one, 0);
		weekOf21(full);
		open(one); // Not counted: the first request may read what later ones do not

		List<String> forOne = statementsToOpen(one);
		List<String> forFull = statementsToOpen(full);

		assertThat(forFull).as("queries of a week with 21 shifts: %s", forFull).hasSameSizeAs(forOne);
	}

	@Test
	@DisplayName("TC-SCRUM-190-25 the week keeps its shifts, places and people, in the same order")
	void theWeekIsAnsweredAsWhenEachShiftWasReadAlone() throws Exception {
		LocalDate monday = LocalDate.parse("2032-04-05");
		weekOf21(LocalDate.parse("2032-03-29"));
		weekOf21(monday);
		weekOf21(LocalDate.parse("2032-04-12"));
		// Answering, covering and publishing again change places one by one, which moves them inside the table
		jdbc.queryForList("SELECT id FROM slot ORDER BY id", UUID.class).stream().filter(id -> id.hashCode() % 3 == 0)
				.forEach(id -> jdbc.update("UPDATE slot SET presence_status = 'COMING' WHERE id = ?", id));

		List<String> expected = new ArrayList<>();
		jdbc.query("SELECT * FROM piquete WHERE duty_date BETWEEN ? AND ? ORDER BY duty_date", shift -> {
			UUID id = shift.getObject("id", UUID.class);
			expected.add("%s %s %s %s %s %s".formatted(id, shift.getString("duty_date"), shift.getString("period"),
					shift.getTimestamp("starts_at").toInstant(), shift.getTimestamp("ends_at").toInstant(),
					shift.getInt("minimum_crew")));
			expected.addAll(jdbc.query("SELECT * FROM slot WHERE piquete_id = ?", (slot, n) -> {
				UUID slotId = slot.getObject("id", UUID.class);
				List<String> holder = jdbc.query("SELECT m.id, m.full_name FROM assignment a JOIN member m "
						+ "ON m.id = a.member_id WHERE a.slot_id = ?", (row, r) -> row.getString(1) + " " + row.getString(2),
						slotId);
				return "  %s %s %s %s %s".formatted(slotId, slot.getString("role"), slot.getString("status"),
						slot.getString("presence_status"), holder.isEmpty() ? "null null" : holder.getFirst());
			}, id));
		}, monday, monday.plusDays(6));

		assertThat(expected).hasSize(21 + 21 * PLACES);
		assertThat(lines(open(monday))).containsExactlyElementsOf(expected);
	}

	private List<String> lines(JsonNode week) {
		List<String> lines = new ArrayList<>();
		week.forEach(shift -> {
			lines.add("%s %s %s %s %s %s".formatted(shift.path("id").asString(), shift.path("dutyDate").asString(),
					shift.path("period").asString(), shift.path("startsAt").asString(), shift.path("endsAt").asString(),
					shift.path("minimumCrew").asInt()));
			shift.path("slots").forEach(slot -> lines.add("  %s %s %s %s %s %s".formatted(slot.path("id").asString(),
					slot.path("role").asString(), slot.path("status").asString(), slot.path("presenceStatus").asString(),
					text(slot.path("memberId")), text(slot.path("memberName")))));
		});
		return lines;
	}

	private static String text(JsonNode value) {
		return value.isString() ? value.asString() : "null";
	}

	private List<String> statementsToOpen(LocalDate monday) throws Exception {
		List<String> sent = new ArrayList<>();
		Statements.SENT.set(sent);
		try {
			open(monday);
		} finally {
			Statements.SENT.remove();
		}
		return sent;
	}

	private JsonNode open(LocalDate monday) throws Exception {
		String week = "%d-W%02d".formatted(monday.get(IsoFields.WEEK_BASED_YEAR),
				monday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		return objectMapper.readTree(mockMvc.perform(get("/api/v1/piquetes").param("week", week)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString());
	}

	// Three shifts on each day, stored in an order that is not the order of the days
	private void weekOf21(LocalDate monday) {
		List<Integer> order = new ArrayList<>();
		for (int i = 0; i < 7 * SHIFTS_A_DAY; i++) {
			order.add(i);
		}
		Collections.shuffle(order, new Random(190));
		order.forEach(i -> shift(monday.plusDays(i / SHIFTS_A_DAY), i % SHIFTS_A_DAY));
	}

	// A published shift of eight hours with five places: two are held, each by a member who is on no other shift
	private void shift(LocalDate day, int ofTheDay) {
		UUID id = UUID.randomUUID();
		var start = day.atTime(ofTheDay * 8, 0).atOffset(ZoneOffset.UTC);
		var end = start.plusHours(8);
		jdbc.update("INSERT INTO piquete (id, duty_date, period, starts_at, ends_at, minimum_crew) VALUES (?, ?, 'DAY', ?, ?, ?)",
				id, day, start, end, PLACES);
		UUID publication = UUID.randomUUID();
		jdbc.update("INSERT INTO week_publication (id, week, status, requested_by, plan, created_at) "
				+ "VALUES (?, '2032-W10', 'PUBLISHED', ?, '{}', now())", publication, MockTokens.SUPERVISOR_ID);
		for (int place = 0; place < PLACES; place++) {
			String role = place == 0 ? "CREW_CHIEF" : "CREW_MEMBER";
			boolean held = place < 2;
			UUID slot = UUID.randomUUID();
			jdbc.update("INSERT INTO slot (id, assignment_id, role, status, piquete_id, shift_starts_at) "
					+ "VALUES (?, ?, ?, ?, ?, ?)", slot, UUID.randomUUID(), role, held ? "FILLED" : "OPEN", id, start);
			if (held) {
				UUID member = UUID.randomUUID();
				jdbc.update("INSERT INTO member (id, full_name, access_role) VALUES (?, ?, 'MEMBER')", member,
						"Synthetic " + member);
				jdbc.update("""
						INSERT INTO assignment (id, publication_id, piquete_id, slot_id, member_id, role, starts_at, ends_at,
						  status, evaluation_state, result, engine_version, proposed_at, evaluated_at, confirmed_at, changed_at)
						VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', 'EVALUATED', 'ELIGIBLE', 'REGRAS_V6', now(), now(), now(), now())
						""", UUID.randomUUID(), publication, id, slot, member, role, start, end);
			}
		}
	}
}
