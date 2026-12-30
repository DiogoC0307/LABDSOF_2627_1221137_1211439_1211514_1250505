package pt.isep.escala.escalaapi.limits;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The admin reads and changes the corps' hour limits (SCRUM-177, ADR 0022), minimum rest and volunteer shift limit
 * (SCRUM-203, ADR 0024), and every change is kept.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@AutoConfigureMockMvc
@Testcontainers
class HourLimitsIT {

	private static final String LIMITS = "/api/v1/hour-limits";
	private static final String HISTORY = LIMITS + "/history";

	private static final String DEFAULT_REST = rest("11", "11", "24", "48", "72");
	private static final String CHANGED_BY = "$.changedBy";
	private static final String REST_CHANGED_BY = "$.minimumRestChangedBy";
	private static final String ADMIN_NAME = "Synthetic Admin";

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	ObjectMapper objectMapper;

	@Autowired
	JdbcTemplate jdbc;

	@BeforeEach
	void defaults() {
		jdbc.update("DELETE FROM hour_limit_change");
		jdbc.update("""
				UPDATE hour_limits SET weekly_professional = 40, weekly_volunteer = 24, extra_professional = 10,
				extra_volunteer = 8, volunteer_shift_limit = 12, rest_after_volunteer_shift = 11,
				rest_after_short_shift = 11, rest_after_day_shift = 24,
				rest_after_night_shift = 48, rest_after_full_day_shift = 72, changed_by = NULL, changed_at = NULL
				""");
	}

	private static String limits(String weeklyProfessional, String weeklyVolunteer, String extraProfessional,
			String extraVolunteer) {
		return """
				{"weeklyHours":{"professional":%s,"volunteer":%s},"extraHours":{"professional":%s,"volunteer":%s}}
				""".formatted(weeklyProfessional, weeklyVolunteer, extraProfessional, extraVolunteer);
	}

	private static String rest(String ofVolunteers, String afterShort, String afterDay, String afterNight,
			String afterFullDay) {
		return """
				{"afterVolunteerShift":%s,"afterShortShift":%s,"afterDayShift":%s,"afterNightShift":%s,
				 "afterFullDayShift":%s}"""
				.formatted(ofVolunteers, afterShort, afterDay, afterNight, afterFullDay);
	}

	/** The default weekly and extra limits, with this minimum rest and volunteer shift limit. */
	private static String limitsWith(String minimumRest, String shorterThan) {
		return """
				{"weeklyHours":{"professional":40,"volunteer":24},"extraHours":{"professional":10,"volunteer":8},
				 "minimumRest":%s,"volunteerShift":{"shorterThan":%s}}
				""".formatted(minimumRest, shorterThan);
	}

	private ResultActions save(String token, String body) throws Exception {
		return mockMvc.perform(put(LIMITS).header(HttpHeaders.AUTHORIZATION, token)
				.contentType(MediaType.APPLICATION_JSON).content(body));
	}

	private ResultActions read(String uri, String token) throws Exception {
		return mockMvc.perform(get(uri).header(HttpHeaders.AUTHORIZATION, token));
	}

	private void nothingChanged() throws Exception {
		read(LIMITS, MockTokens.admin()).andExpect(status().isOk())
				.andExpect(content().json(limits("40", "24", "10", "8")))
				.andExpect(content().json(limitsWith(DEFAULT_REST, "12")))
				.andExpect(jsonPath(CHANGED_BY).isEmpty()).andExpect(jsonPath("$.changedAt").isEmpty())
				.andExpect(jsonPath(REST_CHANGED_BY).isEmpty())
				.andExpect(jsonPath("$.minimumRestChangedAt").isEmpty());
		read(HISTORY, MockTokens.admin()).andExpect(status().isOk()).andExpect(content().json("[]"));
	}

	@Test
	@DisplayName("TC-SCRUM-177-02 the limits start at the worker's defaults, and after a change the next check carries the new ones")
	void theNextCheckCarriesTheNewLimits() throws Exception {
		nothingChanged();
		assertThat(aNewCheck().path("hourLimits")).isEqualTo(objectMapper.readTree(limits("40", "24", "10", "8")));

		save(MockTokens.admin(), limits("40", "20", "10", "8")).andExpect(status().isOk())
				.andExpect(jsonPath("$.weeklyHours.volunteer").value(20));

		assertThat(aNewCheck().path("hourLimits")).isEqualTo(objectMapper.readTree(limits("40", "20", "10", "8")));
	}

	/** The AvaliacaoPedida written for a new shift. */
	private JsonNode aNewCheck() throws Exception {
		jdbc.update("DELETE FROM outbox_event");
		mockMvc.perform(post("/api/v1/piquetes").header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor())
				.contentType(MediaType.APPLICATION_JSON).content("{\"dutyDate\":\"2026-12-03\"}"))
				.andExpect(status().isCreated());
		String pedido = jdbc.queryForObject("SELECT payload FROM outbox_event WHERE routing_key = 'avaliacao.pedida'",
				String.class);
		assertThat(Contracts.eventErrors("avaliacao-pedida.schema.json", pedido)).as(pedido).isEmpty();
		return objectMapper.readTree(pedido);
	}

	@ParameterizedTest(name = "{0} answers {1}")
	@CsvSource({ "null,required", "'\"\"',invalid", "'\"40\"',invalid", "1.5,invalid", "40.0,invalid", "true,invalid",
			"0,too_small", "-1,too_small", "169,too_large", "99999999999999999999,too_large",
			"-99999999999999999999,too_small" })
	@DisplayName("TC-SCRUM-177-03 a value that is empty, not a whole number, below 1 or above 168 answers 400 with the field and a code, and nothing is saved")
	void invalidValues(String value, String code) throws Exception {
		save(MockTokens.admin(), limits("41", value, "11", "9")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.length()").value(1))
				.andExpect(jsonPath("$.errors[0].field").value("weeklyHours.volunteer"))
				.andExpect(jsonPath("$.errors[0].code").value(code));
		nothingChanged();
	}

	@Test
	@DisplayName("TC-SCRUM-177-03 every invalid field is answered at once, on the four limits, and so is a body without them")
	void everyInvalidField() throws Exception {
		save(MockTokens.admin(), limits("0", "169", "1.5", "null")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors").value(objectMapper.convertValue(objectMapper.readTree("""
						[{"field":"weeklyHours.professional","code":"too_small"},
						 {"field":"weeklyHours.volunteer","code":"too_large"},
						 {"field":"extraHours.professional","code":"invalid"},
						 {"field":"extraHours.volunteer","code":"required"}]"""), List.class)));
		for (String body : List.of("{}", "[]", "{\"weeklyHours\":40}")) {
			save(MockTokens.admin(), body).andExpect(status().isBadRequest())
					.andExpect(jsonPath("$.errors.length()").value(4))
					.andExpect(jsonPath("$.errors[0].code").value("required"));
		}
		nothingChanged();
	}

	@Test
	@DisplayName("TC-SCRUM-177-03 1 and 168 are accepted on the four limits")
	void bounds() throws Exception {
		save(MockTokens.admin(), limits("1", "168", "168", "1")).andExpect(status().isOk());
		read(LIMITS, MockTokens.admin()).andExpect(content().json(limits("1", "168", "168", "1")));
		save(MockTokens.admin(), limits("168", "1", "1", "168")).andExpect(status().isOk());
		read(LIMITS, MockTokens.admin()).andExpect(content().json(limits("168", "1", "1", "168")));
	}

	@Test
	@DisplayName("TC-SCRUM-177-04 a member and a supervisor get 403 on the limits and their history, no token gets 401, and nothing changes")
	void onlyTheAdmin() throws Exception {
		for (String token : List.of(MockTokens.member(), MockTokens.supervisor())) {
			save(token, limits("41", "25", "11", "9")).andExpect(status().isForbidden());
			read(LIMITS, token).andExpect(status().isForbidden());
			read(HISTORY, token).andExpect(status().isForbidden());
		}
		mockMvc.perform(put(LIMITS).contentType(MediaType.APPLICATION_JSON).content(limits("41", "25", "11", "9")))
				.andExpect(status().isUnauthorized());
		nothingChanged();
	}

	@Test
	@DisplayName("TC-SCRUM-177-05 each value that changed is kept with the old and the new one, who and when, the newest first; saving the same values adds nothing")
	void history() throws Exception {
		save(MockTokens.admin(), limits("40", "20", "10", "6")).andExpect(status().isOk())
				.andExpect(jsonPath(CHANGED_BY).value(ADMIN_NAME))
				.andExpect(jsonPath("$.changedAt").isNotEmpty());
		save(MockTokens.admin(), limits("40", "20", "10", "6")).andExpect(status().isOk());
		save(MockTokens.admin(), limits("38", "20", "10", "6")).andExpect(status().isOk());

		read(HISTORY, MockTokens.admin()).andExpect(status().isOk())
				.andExpect(content().json("""
						[{"limit":"WEEKLY_PROFESSIONAL","oldValue":40,"newValue":38,"changedBy":"Synthetic Admin"},
						 {"limit":"EXTRA_VOLUNTEER","oldValue":8,"newValue":6,"changedBy":"Synthetic Admin"},
						 {"limit":"WEEKLY_VOLUNTEER","oldValue":24,"newValue":20,"changedBy":"Synthetic Admin"}]"""))
				.andExpect(jsonPath("$.length()").value(3))
				.andExpect(jsonPath("$[0].limit").value("WEEKLY_PROFESSIONAL"))
				.andExpect(jsonPath("$[0].changedAt").isNotEmpty());
	}

	@Test
	@DisplayName("TC-SCRUM-203-01 the minimum rest and the volunteer shift limit start at the worker's defaults, and each section says who changed it last and when")
	void eachSectionHasWhoChangedIt() throws Exception {
		nothingChanged();

		save(MockTokens.admin(), limitsWith(rest("11", "12", "24", "48", "72"), "12")).andExpect(status().isOk())
				.andExpect(jsonPath("$.minimumRest.afterShortShift").value(12))
				.andExpect(jsonPath(REST_CHANGED_BY).value(ADMIN_NAME))
				.andExpect(jsonPath("$.minimumRestChangedAt").isNotEmpty())
				.andExpect(jsonPath(CHANGED_BY).isEmpty()).andExpect(jsonPath("$.changedAt").isEmpty());

		defaults();
		save(MockTokens.admin(), limitsWith(DEFAULT_REST, "10")).andExpect(status().isOk())
				.andExpect(jsonPath("$.volunteerShift.shorterThan").value(10))
				.andExpect(jsonPath(CHANGED_BY).value(ADMIN_NAME)).andExpect(jsonPath("$.changedAt").isNotEmpty())
				.andExpect(jsonPath(REST_CHANGED_BY).isEmpty());
	}

	@Test
	@DisplayName("TC-SCRUM-203-02, 07 after a change the next check carries the new minimum rest and volunteer shift limit")
	void theNextCheckCarriesTheNewRest() throws Exception {
		JsonNode before = aNewCheck();
		assertThat(before.path("minimumRest")).isEqualTo(objectMapper.readTree(DEFAULT_REST));
		assertThat(before.path("volunteerShiftLimit").asInt()).isEqualTo(12);

		String rest = rest("13", "12", "25", "49", "71");
		save(MockTokens.admin(), limitsWith(rest, "10")).andExpect(status().isOk());

		JsonNode after = aNewCheck();
		assertThat(after.path("minimumRest")).isEqualTo(objectMapper.readTree(rest));
		assertThat(after.path("volunteerShiftLimit").asInt()).isEqualTo(10);
	}

	@ParameterizedTest(name = "{0} answers {1}")
	@CsvSource({ "null,required", "'\"\"',invalid", "1.5,invalid", "0,too_small", "-1,too_small", "73,too_large" })
	@DisplayName("TC-SCRUM-203-03 a minimum rest that is empty, not a whole number, below 1 or above 72 answers 400 with the field and a code, and nothing is saved")
	void invalidRest(String value, String code) throws Exception {
		save(MockTokens.admin(), limitsWith(rest("13", "12", "25", value, "71"), "10")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.length()").value(1))
				.andExpect(jsonPath("$.errors[0].field").value("minimumRest.afterNightShift"))
				.andExpect(jsonPath("$.errors[0].code").value(code));
		nothingChanged();
	}

	@ParameterizedTest(name = "{0} answers {1}")
	@CsvSource({ "null,required", "'\"\"',invalid", "1.5,invalid", "0,too_small", "25,too_large" })
	@DisplayName("TC-SCRUM-203-07 a volunteer shift limit that is empty, not a whole number, below 1 or above 24 answers 400 with the field and a code, and nothing is saved")
	void invalidVolunteerShift(String value, String code) throws Exception {
		save(MockTokens.admin(), limitsWith(rest("13", "12", "25", "49", "71"), value)).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.length()").value(1))
				.andExpect(jsonPath("$.errors[0].field").value("volunteerShift.shorterThan"))
				.andExpect(jsonPath("$.errors[0].code").value(code));
		nothingChanged();
	}

	@Test
	@DisplayName("TC-SCRUM-203-03, 07 a minimum rest of 1 and 72 and a volunteer shift limit of 1 and 24 are accepted")
	void boundsOfRestAndVolunteerShift() throws Exception {
		for (String body : List.of(limitsWith(rest("72", "1", "72", "1", "72"), "1"), limitsWith(rest("1", "72", "1", "72", "1"), "24"))) {
			save(MockTokens.admin(), body).andExpect(status().isOk());
			read(LIMITS, MockTokens.admin()).andExpect(content().json(body));
		}
	}

	@Test
	@DisplayName("TC-SCRUM-203-03 a request with only the four hour limits leaves the rest as it is, and a group that is sent must be complete")
	void aGroupLeftOutStaysAsItIs() throws Exception {
		String rest = rest("13", "12", "25", "49", "71");
		save(MockTokens.admin(), limitsWith(rest, "10")).andExpect(status().isOk());
		save(MockTokens.admin(), limits("41", "24", "10", "8")).andExpect(status().isOk())
				.andExpect(jsonPath("$.weeklyHours.professional").value(41))
				.andExpect(jsonPath("$.volunteerShift.shorterThan").value(10))
				.andExpect(jsonPath("$.minimumRest.afterFullDayShift").value(71));

		save(MockTokens.admin(), limitsWith("{\"afterShortShift\":11}", "12")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.length()").value(4))
				.andExpect(jsonPath("$.errors[0].field").value("minimumRest.afterVolunteerShift"))
				.andExpect(jsonPath("$.errors[0].code").value("required"));
		save(MockTokens.admin(), limitsWith("null", "12")).andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors.length()").value(5));
		read(LIMITS, MockTokens.admin()).andExpect(content().json(limits("41", "24", "10", "8")))
				.andExpect(jsonPath("$.minimumRest.afterShortShift").value(12));
	}

	@Test
	@DisplayName("TC-SCRUM-203-04, 07 a member and a supervisor get 403 when they send a minimum rest or a volunteer shift limit, and nothing changes")
	void onlyTheAdminChangesTheRest() throws Exception {
		for (String token : List.of(MockTokens.member(), MockTokens.supervisor())) {
			save(token, limitsWith(rest("13", "12", "25", "49", "71"), "10")).andExpect(status().isForbidden());
		}
		nothingChanged();
	}

	@Test
	@DisplayName("TC-SCRUM-203-05, 07 each rest and the volunteer shift limit that changed is in the history with the old and the new value, who and when")
	void historyOfTheRest() throws Exception {
		save(MockTokens.admin(), limitsWith(rest("13", "12", "25", "49", "71"), "10")).andExpect(status().isOk());

		read(HISTORY, MockTokens.admin()).andExpect(status().isOk())
				.andExpect(content().json("""
						[{"limit":"REST_AFTER_DAY_SHIFT","oldValue":24,"newValue":25,"changedBy":"Synthetic Admin"},
						 {"limit":"REST_AFTER_FULL_DAY_SHIFT","oldValue":72,"newValue":71,"changedBy":"Synthetic Admin"},
						 {"limit":"REST_AFTER_NIGHT_SHIFT","oldValue":48,"newValue":49,"changedBy":"Synthetic Admin"},
						 {"limit":"REST_AFTER_SHORT_SHIFT","oldValue":11,"newValue":12,"changedBy":"Synthetic Admin"},
						 {"limit":"REST_AFTER_VOLUNTEER_SHIFT","oldValue":11,"newValue":13,"changedBy":"Synthetic Admin"},
						 {"limit":"VOLUNTEER_SHIFT_LIMIT","oldValue":12,"newValue":10,"changedBy":"Synthetic Admin"}]"""))
				.andExpect(jsonPath("$.length()").value(6))
				.andExpect(jsonPath("$[0].changedAt").isNotEmpty());
	}
}
