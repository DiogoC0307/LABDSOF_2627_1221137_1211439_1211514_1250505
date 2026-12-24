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

/** The admin reads and changes the corps' hour limits, and every change is kept (SCRUM-177, ADR 0022). */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@AutoConfigureMockMvc
@Testcontainers
class HourLimitsIT {

	private static final String LIMITS = "/api/v1/hour-limits";
	private static final String HISTORY = LIMITS + "/history";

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
				extra_volunteer = 8, changed_by = NULL, changed_at = NULL
				""");
	}

	private static String limits(String weeklyProfessional, String weeklyVolunteer, String extraProfessional,
			String extraVolunteer) {
		return """
				{"weeklyHours":{"professional":%s,"volunteer":%s},"extraHours":{"professional":%s,"volunteer":%s}}
				""".formatted(weeklyProfessional, weeklyVolunteer, extraProfessional, extraVolunteer);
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
				.andExpect(jsonPath("$.changedBy").isEmpty()).andExpect(jsonPath("$.changedAt").isEmpty());
		read(HISTORY, MockTokens.admin()).andExpect(status().isOk()).andExpect(content().json("[]"));
	}

	@Test
	@DisplayName("TC-SCRUM-177-02 the limits start at the worker's defaults, and after a change the next check carries the new ones")
	void theNextCheckCarriesTheNewLimits() throws Exception {
		nothingChanged();
		assertThat(limitsOfANewCheck()).isEqualTo(objectMapper.readTree(limits("40", "24", "10", "8")));

		save(MockTokens.admin(), limits("40", "20", "10", "8")).andExpect(status().isOk())
				.andExpect(jsonPath("$.weeklyHours.volunteer").value(20));

		assertThat(limitsOfANewCheck()).isEqualTo(objectMapper.readTree(limits("40", "20", "10", "8")));
	}

	/** hourLimits of the AvaliacaoPedida written for a new shift. */
	private JsonNode limitsOfANewCheck() throws Exception {
		jdbc.update("DELETE FROM outbox_event");
		mockMvc.perform(post("/api/v1/piquetes").header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor())
				.contentType(MediaType.APPLICATION_JSON).content("{\"dutyDate\":\"2026-12-03\"}"))
				.andExpect(status().isCreated());
		String pedido = jdbc.queryForObject("SELECT payload FROM outbox_event WHERE routing_key = 'avaliacao.pedida'",
				String.class);
		assertThat(Contracts.eventErrors("avaliacao-pedida.schema.json", pedido)).as(pedido).isEmpty();
		return objectMapper.readTree(pedido).path("hourLimits");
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
				.andExpect(jsonPath("$.changedBy").value("Synthetic Admin"))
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
}
