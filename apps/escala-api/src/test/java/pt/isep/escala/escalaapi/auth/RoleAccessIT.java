package pt.isep.escala.escalaapi.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** The mocked sign-in and the role check on the server (SCRUM-63, ADR 0006, access-control matrix on 09). */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@AutoConfigureMockMvc
@Testcontainers
@ExtendWith(OutputCaptureExtension.class)
class RoleAccessIT {

	static final UUID INACTIVE_ID = UUID.fromString("00000000-0000-4000-8000-0000000000ff");

	/** The access table of the security documentation is the expected result: a new endpoint needs a line there. */
	static final Path ACCESS_TABLE = Path.of("../../docs/security/README.md");

	// | GET | `/api/v1/members` | no token | member | supervisor | admin | ...
	private static final Pattern ACCESS_LINE = Pattern.compile(
			"\\| ([A-Z]+) \\| `([^`]+)` \\| ([✅❌]) \\| ([✅❌]) \\| ([✅❌]) \\| ([✅❌]) \\|.*");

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
	@Qualifier("requestMappingHandlerMapping")
	RequestMappingHandlerMapping mappings;

	@BeforeEach
	void inactiveMember() {
		jdbc.update("""
				INSERT INTO member (id, full_name, access_role, active) VALUES (?, 'Synthetic Inactive', 'SUPERVISOR', false)
				ON CONFLICT (id) DO NOTHING
				""", INACTIVE_ID);
	}

	@Test
	@DisplayName("TC-SCRUM-63-02 a member calling the supervisor-only POST /api/v1/piquetes gets 403 and nothing changes")
	void memberCannotCreatePiquete() throws Exception {
		Map<String, Long> before = rowCounts();

		mockMvc.perform(createPiquete().header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isForbidden());

		assertThat(rowCounts()).isEqualTo(before);
	}

	@Test
	@DisplayName("TC-SCRUM-63-02 the admin cannot build the schedule either (09: admin ❌ on build and publish): 403, nothing changes")
	void adminCannotCreatePiquete() throws Exception {
		Map<String, Long> before = rowCounts();

		mockMvc.perform(createPiquete().header(HttpHeaders.AUTHORIZATION, MockTokens.admin()))
				.andExpect(status().isForbidden());

		assertThat(rowCounts()).isEqualTo(before);
	}

	@ParameterizedTest(name = "{0} {1}")
	@CsvSource({
			"POST, /api/v1/swaps/{id}/reject",
			"POST, /api/v1/cover-requests/{id}/approve",
			"POST, /api/v1/cover-requests/{id}/reject",
			"GET, /api/v1/cover-requests/{id}",
			"POST, /api/v1/cover-requests/{id}/direct-checks",
			"GET, /api/v1/cover-requests/{id}/direct-checks",
			"POST, /api/v1/cover-requests/{id}/assign",
			"POST, /api/v1/assignments/{id}/confirm",
			"POST, /api/v1/extra-hours/{id}/approve",
			"POST, /api/v1/extra-hours/{id}/reject"})
	@DisplayName("TC-SCRUM-195-01 the supervisor's decisions answer 403 to a member and to the admin, and nothing changes")
	void supervisorOnlyEndpointsRefuseTheOtherRoles(String method, String path) throws Exception {
		Map<String, Long> before = rowCounts();
		String unknown = path.replace("{id}", UUID.randomUUID().toString());
		String body = """
				{"reason": "Synthetic reason", "version": 0, "memberId": "%s", "checkId": "%s"}
				""".formatted(MockTokens.MEMBER_ID, UUID.randomUUID());

		for (String token : List.of(MockTokens.member(), MockTokens.admin())) {
			mockMvc.perform(request(HttpMethod.valueOf(method), unknown).header(HttpHeaders.AUTHORIZATION, token)
							.contentType(MediaType.APPLICATION_JSON).content(body))
					.andExpect(status().isForbidden());
		}
		// the supervisor passes the role check: for them the unknown ID is only not found
		mockMvc.perform(request(HttpMethod.valueOf(method), unknown).header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor())
						.contentType(MediaType.APPLICATION_JSON).content(body))
				.andExpect(status().isNotFound());

		assertThat(rowCounts()).isEqualTo(before);
	}

	@Test
	@DisplayName("TC-SCRUM-195-01 GET /api/v1/corps-settings answers 403 to a member and 200 to the supervisor and the admin")
	void memberCannotReadTheCorpsSettings() throws Exception {
		mockMvc.perform(get("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isForbidden());

		for (String token : List.of(MockTokens.supervisor(), MockTokens.admin())) {
			mockMvc.perform(get("/api/v1/corps-settings").header(HttpHeaders.AUTHORIZATION, token))
					.andExpect(status().isOk());
		}
	}

	/** Who SecurityConfig lets through to an endpoint; without a token the answer is 401 and not 403. */
	record Access(String method, String path, boolean noToken, boolean member, boolean supervisor, boolean admin) {

		String endpoint() {
			return method + " " + path;
		}

		@Override
		public String toString() {
			return endpoint();
		}
	}

	static List<Access> accessTable() throws IOException {
		return Files.readAllLines(ACCESS_TABLE).stream().map(ACCESS_LINE::matcher).filter(Matcher::matches)
				.map(line -> new Access(line.group(1), line.group(2), "✅".equals(line.group(3)), "✅".equals(line.group(4)),
						"✅".equals(line.group(5)), "✅".equals(line.group(6))))
				.toList();
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("accessTable")
	@DisplayName("TC-SCRUM-195-03 only the roles of the access table reach the endpoint: the others get 403, no token 401, and nothing changes")
	void onlyTheRolesOfTheTableReachTheEndpoint(Access access) throws Exception {
		Map<String, String> before = databaseContents();
		expectReached(access.noToken(), access, "no token", null);
		expectReached(access.member(), access, "the member", MockTokens.member());
		expectReached(access.supervisor(), access, "the supervisor", MockTokens.supervisor());
		expectReached(access.admin(), access, "the admin", MockTokens.admin());
		assertThat(databaseContents()).isEqualTo(before);
	}

	@Test
	@DisplayName("TC-SCRUM-195-04 every endpoint the API serves has one line in the access table, and every line is an endpoint")
	void everyEndpointHasALineInTheTable() throws Exception {
		List<String> served = mappings.getHandlerMethods().keySet().stream()
				.flatMap(info -> info.getPatternValues().stream()
						.filter(path -> !"/error".equals(path))
						.flatMap(path -> info.getMethodsCondition().getMethods().stream().map(method -> method + " " + path)))
				.toList();

		assertThat(accessTable()).extracting(Access::endpoint).containsExactlyInAnyOrderElementsOf(served);
	}

	@ParameterizedTest(name = "{0} {1}")
	@CsvSource({
			"GET, /api/v1/not-an-endpoint",
			"DELETE, /api/v1/members/{id}",
			"GET, /actuator/env"})
	@DisplayName("TC-SCRUM-195-05 an address without a rule is closed to every role: 403, and 401 without a token")
	void anAddressWithoutARuleIsClosed(String method, String path) throws Exception {
		onlyTheRolesOfTheTableReachTheEndpoint(new Access(method, path, false, false, false, false));
	}

	/**
	 * Refused means that no controller was reached, so nothing could change. A caller who gets through may still be
	 * refused by the service (their own data only, professionals only), which has its own tests.
	 */
	private void expectReached(boolean allowed, Access access, String caller, String token) throws Exception {
		String uri = access.path().replace("{id}", UUID.randomUUID().toString()).replace("{week}", "2027-W10");
		MockHttpServletRequestBuilder request = request(HttpMethod.valueOf(access.method()), uri)
				.contentType(MediaType.APPLICATION_JSON).content("{}");
		if (token != null) {
			request.header(HttpHeaders.AUTHORIZATION, token);
		}
		MvcResult result = mockMvc.perform(request).andReturn();
		assertThat(result.getHandler() != null).as("%s reaches %s", caller, access).isEqualTo(allowed);
		if (!allowed) {
			assertThat(result.getResponse().getStatus()).as("%s calls %s", caller, access)
					.isEqualTo(token == null ? 401 : 403);
		}
	}

	@Test
	@DisplayName("the supervisor creates a piquete, and every role reads the schedule")
	void supervisorCreatesAndEveryRoleReads() throws Exception {
		mockMvc.perform(createPiquete().header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isCreated());

		for (String token : List.of(MockTokens.member(), MockTokens.supervisor(), MockTokens.admin())) {
			mockMvc.perform(get("/api/v1/piquetes").header(HttpHeaders.AUTHORIZATION, token))
					.andExpect(status().isOk());
		}
	}

	@Test
	@DisplayName("TC-SCRUM-63-03 without a token, the business endpoints answer 401 and nothing changes")
	void noTokenIsUnauthorized() throws Exception {
		Map<String, Long> before = rowCounts();

		mockMvc.perform(get("/api/v1/piquetes")).andExpect(status().isUnauthorized());
		mockMvc.perform(createPiquete()).andExpect(status().isUnauthorized());

		assertThat(rowCounts()).isEqualTo(before);
	}

	@ParameterizedTest(name = "{0}")
	@ValueSource(strings = {
			"Bearer not-a-mock-token",
			"Bearer mock.%%%",
			"Bearer mock.bm90IGpzb24",
			"Basic c3VwZXJ2aXNvcjpzZWNyZXQ"})
	@DisplayName("TC-SCRUM-63-03 a token that cannot be read answers 401")
	void unreadableTokenIsUnauthorized(String authorization) throws Exception {
		mockMvc.perform(get("/api/v1/piquetes").header(HttpHeaders.AUTHORIZATION, authorization))
				.andExpect(status().isUnauthorized());
	}

	@Test
	@DisplayName("TC-SCRUM-63-03 a token of an unknown or inactive member, or with another role than the member's, answers 401")
	void tokenNotMatchingAnActiveMemberIsUnauthorized() throws Exception {
		Map<String, Long> before = rowCounts();

		mockMvc.perform(createPiquete().header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(UUID.randomUUID(), "SUPERVISOR")))
				.andExpect(status().isUnauthorized());
		mockMvc.perform(createPiquete().header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(INACTIVE_ID, "SUPERVISOR")))
				.andExpect(status().isUnauthorized());
		mockMvc.perform(createPiquete()
						.header(HttpHeaders.AUTHORIZATION, MockTokens.bearer(MockTokens.MEMBER_ID, "SUPERVISOR")))
				.andExpect(status().isUnauthorized());

		assertThat(rowCounts()).isEqualTo(before);
	}

	@Test
	@DisplayName("TC-SCRUM-63-03 mock-sign-in with an unknown or inactive memberId answers 401 and issues no token")
	void signInOfUnknownOrInactiveMemberIsUnauthorized() throws Exception {
		for (UUID memberId : List.of(UUID.randomUUID(), INACTIVE_ID)) {
			String body = mockMvc.perform(post("/api/v1/auth/mock-sign-in")
							.contentType(MediaType.APPLICATION_JSON)
							.content("{\"memberId\":\"" + memberId + "\"}"))
					.andExpect(status().isUnauthorized())
					.andReturn().getResponse().getContentAsString();
			assertThat(body).doesNotContain("mock.").doesNotContain("token");
		}
	}

	@Test
	@DisplayName("TC-SCRUM-63-04 without a token, the health endpoints answer as before")
	void healthIsOpen() throws Exception {
		mockMvc.perform(get("/actuator/health")).andExpect(status().isOk());
		mockMvc.perform(get("/actuator/health/liveness")).andExpect(status().isOk());
		mockMvc.perform(get("/actuator/health/readiness")).andExpect(status().isOk());
	}

	@Test
	@DisplayName("the sign-in screen lists the three active seeded users, without contacts, and never an inactive one")
	void mockUsersListsActiveSeededUsers() throws Exception {
		String body = mockMvc.perform(get("/api/v1/auth/mock-users"))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString();
		JsonNode users = objectMapper.readTree(body);

		assertThat(users.findValuesAsString("id")).containsExactlyInAnyOrder(
				MockTokens.MEMBER_ID.toString(), MockTokens.SUPERVISOR_ID.toString(), MockTokens.ADMIN_ID.toString());
		assertThat(users.findValuesAsString("role")).containsExactlyInAnyOrder("MEMBER", "SUPERVISOR", "ADMIN");
		for (JsonNode user : users) {
			assertThat(user.propertyNames()).containsExactlyInAnyOrder("id", "fullName", "role");
		}
	}

	@Test
	@DisplayName("mock-sign-in of the supervisor issues a token that the API accepts for the supervisor-only endpoint")
	void signInIssuesAWorkingToken() throws Exception {
		String body = mockMvc.perform(post("/api/v1/auth/mock-sign-in")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"memberId\":\"" + MockTokens.SUPERVISOR_ID + "\"}"))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.memberId").value(MockTokens.SUPERVISOR_ID.toString()))
				.andExpect(jsonPath("$.role").value("SUPERVISOR"))
				.andExpect(jsonPath("$.fullName").value("Synthetic Supervisor"))
				.andReturn().getResponse().getContentAsString();
		String token = objectMapper.readTree(body).path("token").asText();

		mockMvc.perform(createPiquete().header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
				.andExpect(status().isCreated());
	}

	@Test
	@DisplayName("the bearer token is never written to the logs")
	void tokenIsNotLogged(CapturedOutput output) throws Exception {
		String token = MockTokens.token(MockTokens.SUPERVISOR_ID, "SUPERVISOR");
		mockMvc.perform(createPiquete().header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
				.andExpect(status().isCreated());
		mockMvc.perform(get("/api/v1/piquetes").header(HttpHeaders.AUTHORIZATION, "Bearer " + token + "x"))
				.andExpect(status().isUnauthorized());

		assertThat(output.getAll()).doesNotContain(token.substring("mock.".length()));
	}

	private static MockHttpServletRequestBuilder createPiquete() {
		return post("/api/v1/piquetes").contentType(MediaType.APPLICATION_JSON).content("{\"dutyDate\":\"2026-12-01\"}");
	}

	private Map<String, Long> rowCounts() {
		return Map.of(
				"piquete", count("piquete"),
				"slot", count("slot"),
				"outbox_event", count("outbox_event"));
	}

	/** The rows of every table, so a changed value shows too; of the outbox only their number, as its relay marks them. */
	private Map<String, String> databaseContents() {
		Map<String, String> contents = new LinkedHashMap<>();
		for (String table : jdbc.queryForList("""
				SELECT table_name FROM information_schema.tables
				WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name
				""", String.class)) {
			contents.put(table, "outbox_event".equals(table) ? String.valueOf(count(table)) : jdbc.queryForObject(
					"SELECT coalesce(string_agg(r::text, chr(10) ORDER BY r::text), '') FROM " + table + " r", String.class));
		}
		return contents;
	}

	private long count(String table) {
		return jdbc.queryForObject("SELECT count(*) FROM " + table, Long.class);
	}
}
