package pt.isep.escala.escalaapi.certification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import pt.isep.escala.escalaapi.contract.Contracts;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The admin's "Expiring soon" list (SCRUM-81, RF03): certifications that expire within 30 days, and those already
 * expired, on Lisbon dates; only for the admin. Synthetic data only.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@AutoConfigureMockMvc
class ExpiringCertificationsIT {

	@ServiceConnection
	static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@ServiceConnection
	static final RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	static {
		postgres.start();
		rabbit.start();
	}

	private static final String PATH = "/api/v1/expiring-certifications";

	private static final ZoneId LISBON = ZoneId.of("Europe/Lisbon");

	@Autowired
	MockMvc mockMvc;

	@Autowired
	ObjectMapper objectMapper;

	@Test
	@DisplayName("TC-SCRUM-81-01/02 lists who, which certification and when, from expired to in exactly 30 days, not 31")
	void expiringSoon() throws Exception {
		LocalDate today = LocalDate.now(LISBON);
		UUID ana = member("Expiring Ana", today.plusDays(12), today.plusDays(31));
		UUID rui = member("Expiring Rui", today.minusDays(1), today.plusDays(30));
		UUID marta = member("Expiring Marta", today, today.plusYears(2));

		JsonNode list = read(MockTokens.admin(), 200);

		assertThat(list.path("withinDays").asInt()).isEqualTo(30);
		assertThat(list.path("today").asString()).isEqualTo(today.toString());
		List<String> mine = new ArrayList<>();
		list.path("certifications").forEach(each -> {
			UUID member = UUID.fromString(each.path("memberId").asString());
			if (member.equals(ana) || member.equals(rui) || member.equals(marta)) {
				mine.add("%s %s %s %d %s".formatted(each.path("memberName").asString(),
						each.path("certificationCode").asString(), each.path("expiresOn").asString(),
						each.path("daysLeft").asLong(), each.path("expired").asBoolean()));
			}
		});
		// Earliest first: the expired one, the one valid until today, then 12 and exactly 30 days; 31 days is not there
		assertThat(mine).containsExactly(
				"Expiring Rui TAS %s -1 true".formatted(today.minusDays(1)),
				"Expiring Marta TAS %s 0 false".formatted(today),
				"Expiring Ana TAS %s 12 false".formatted(today.plusDays(12)),
				"Expiring Rui TAT %s 30 false".formatted(today.plusDays(30)));
		assertThat(list.path("certifications").get(0).path("certificationName").asString()).isNotBlank();
	}

	@Test
	@DisplayName("TC-SCRUM-81-02 the days are the corps' setting: with 40, one in 31 days is listed")
	void configurableDays() throws Exception {
		LocalDate today = LocalDate.now(LISBON);
		UUID nuno = member("Expiring Nuno", today.plusDays(31), today.plusDays(41));
		try {
			settings("{\"approvalRequired\":false,\"certificationWarningDays\":40}", 200);
			JsonNode list = read(MockTokens.admin(), 200);
			assertThat(list.path("withinDays").asInt()).isEqualTo(40);
			List<Long> days = new ArrayList<>();
			list.path("certifications").forEach(each -> {
				if (nuno.toString().equals(each.path("memberId").asString())) {
					days.add(each.path("daysLeft").asLong());
				}
			});
			assertThat(days).containsExactly(31L);
			settings("{\"approvalRequired\":false,\"certificationWarningDays\":0}", 400);
			settings("{\"approvalRequired\":false,\"certificationWarningDays\":366}", 400);
		} finally {
			settings("{\"approvalRequired\":false,\"certificationWarningDays\":30}", 200);
		}
	}

	@Test
	@DisplayName("TC-SCRUM-81-03 members and supervisors don't see the list: 403")
	void onlyTheAdmin() throws Exception {
		mockMvc.perform(get(PATH).header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isForbidden());
		mockMvc.perform(get(PATH).header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isForbidden());
		mockMvc.perform(get(PATH)).andExpect(status().isUnauthorized());
	}

	// A crew member with a TAS and a TAT that expire on these days, registered by the admin
	private UUID member(String name, LocalDate tas, LocalDate tat) throws Exception {
		String body = """
				{"fullName":"%s","rank":"FIREFIGHTER_1ST_CLASS","serviceType":"PROFESSIONAL","rosterStatus":"ACTIVE_ROSTER",
				 "withinAgeLimit":true,"contact":null,"functions":["CREW_MEMBER"],"licences":[],
				 "certifications":[{"type":"TAS","issuedOn":"%s","expiresOn":"%s"},
				                   {"type":"TAT","issuedOn":"%s","expiresOn":"%s"}]}
				""".formatted(name, tas.minusYears(5), tas, tat.minusYears(5), tat);
		String response = mockMvc.perform(post("/api/v1/members").header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isCreated())
				.andReturn().getResponse().getContentAsString();
		return UUID.fromString(objectMapper.readTree(response).path("id").asString());
	}

	private JsonNode read(String token, int expected) throws Exception {
		MockHttpServletResponse response = mockMvc.perform(get(PATH).header(HttpHeaders.AUTHORIZATION, token))
				.andReturn().getResponse();
		assertThat(response.getStatus()).isEqualTo(expected);
		assertThat(Contracts.responseErrors("GET", PATH, expected, "application/json", response.getContentAsString()))
				.isEmpty();
		return objectMapper.readTree(response.getContentAsString());
	}

	private void settings(String body, int expected) throws Exception {
		MockHttpServletResponse response = mockMvc.perform(put("/api/v1/corps-settings")
						.header(HttpHeaders.AUTHORIZATION, MockTokens.admin())
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andReturn().getResponse();
		assertThat(response.getStatus()).isEqualTo(expected);
		assertThat(Contracts.responseErrors("PUT", "/api/v1/corps-settings", expected, "application/json",
				response.getContentAsString())).isEmpty();
	}
}
