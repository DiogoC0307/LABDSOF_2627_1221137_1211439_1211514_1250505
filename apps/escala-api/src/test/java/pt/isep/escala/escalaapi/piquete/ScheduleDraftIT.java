package pt.isep.escala.escalaapi.piquete;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.temporal.IsoFields;
import java.time.temporal.TemporalAdjusters;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.escalaapi.auth.MockTokens;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The supervisor's draft of a week, saved on the server as they build it (SCRUM-170): it is there again after a reload
 * or on another device, members never see it, and it goes when it is discarded or the week is published.
 */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@AutoConfigureMockMvc
@Testcontainers
class ScheduleDraftIT {

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	// Each test takes the next week from four weeks ahead, so they never share a week
	private static final AtomicInteger NEXT_WEEK = new AtomicInteger(4);

	private static final String DRAFTS = "/api/v1/schedule-drafts/";

	@Autowired
	MockMvc mockMvc;

	@Autowired
	ObjectMapper objectMapper;

	private record Week(String iso, LocalDate wednesday) {
	}

	private static Week nextWeek() {
		LocalDate monday = LocalDate.now(PiqueteService.LISBON)
				.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
				.plusWeeks(NEXT_WEEK.getAndIncrement());
		String iso = "%d-W%02d".formatted(monday.get(IsoFields.WEEK_BASED_YEAR),
				monday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR));
		return new Week(iso, monday.plusDays(2));
	}

	private static String at(LocalDate day, String time) {
		return ZonedDateTime.of(day, LocalTime.parse(time), PiqueteService.LISBON).toOffsetDateTime().toString();
	}

	/** A new shift as the PWA sends it, from 08:00 to 20:00 on that day, with one crew chief and one crew member. */
	private static String shift(String key, LocalDate day, String assigned) {
		return """
				{"key":"%s","id":null,"dutyDate":"%s","period":"DAY","startsAt":"%s","endsAt":"%s",
				 "crew":[{"role":"CREW_CHIEF","count":1},{"role":"CREW_MEMBER","count":1}],"assigned":[%s]}"""
				.formatted(key, day, at(day, "08:00"), at(day, "20:00"), assigned);
	}

	private static String onShift(String role) {
		return "{\"role\":\"%s\",\"memberId\":\"%s\"}".formatted(role, MockTokens.MEMBER_ID);
	}

	private static String week(String iso, String... shifts) {
		return "{\"week\":\"%s\",\"shifts\":[%s]}".formatted(iso, String.join(",", shifts));
	}

	private static MockHttpServletRequestBuilder save(String week, String body, String token) {
		return put(DRAFTS + week).contentType(MediaType.APPLICATION_JSON).content(body)
				.header(HttpHeaders.AUTHORIZATION, token);
	}

	private static MockHttpServletRequestBuilder read(String week, String token) {
		return get(DRAFTS + week).header(HttpHeaders.AUTHORIZATION, token);
	}

	private JsonNode draft(String week) throws Exception {
		return objectMapper.readTree(mockMvc.perform(read(week, MockTokens.supervisor()))
				.andExpect(status().isOk())
				.andReturn().getResponse().getContentAsString());
	}

	@Test
	@DisplayName("TC-SCRUM-65-25 the supervisor's draft is there again when they come back, with its shifts and who is on them")
	void theDraftIsThereAgain() throws Exception {
		Week week = nextWeek();
		mockMvc.perform(read(week.iso(), MockTokens.supervisor())).andExpect(status().isNotFound());

		mockMvc.perform(save(week.iso(), week(week.iso(), shift("new-1", week.wednesday(), onShift("CREW_CHIEF"))),
						MockTokens.supervisor()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$.week").value(week.iso()))
				.andExpect(jsonPath("$.updatedAt").isNotEmpty());

		JsonNode saved = draft(week.iso());
		assertThat(saved.path("shifts")).hasSize(1);
		JsonNode shift = saved.path("shifts").get(0);
		assertThat(shift.path("key").asString()).isEqualTo("new-1");
		assertThat(shift.path("dutyDate").asString()).isEqualTo(week.wednesday().toString());
		assertThat(shift.path("assigned").get(0).path("memberId").asString()).isEqualTo(MockTokens.MEMBER_ID.toString());
		assertThat(shift.path("assigned").get(0).path("role").asString()).isEqualTo("CREW_CHIEF");

		// Saving again replaces the draft: the shift is gone, a new one is there
		mockMvc.perform(save(week.iso(), week(week.iso(), shift("new-2", week.wednesday(), "")),
						MockTokens.supervisor()))
				.andExpect(status().isOk());
		JsonNode replaced = draft(week.iso());
		assertThat(replaced.path("shifts")).hasSize(1);
		assertThat(replaced.path("shifts").get(0).path("key").asString()).isEqualTo("new-2");
		assertThat(replaced.path("shifts").get(0).path("assigned")).isEmpty();
	}

	@Test
	@DisplayName("TC-SCRUM-202-03 the draft keeps who the supervisor had seen on each published shift, also after a reload; a draft from before has none")
	void theDraftKeepsWhoTheSupervisorHadSeen() throws Exception {
		Week week = nextWeek();
		UUID published = UUID.randomUUID();
		String body = """
				{"week":"%s","shifts":[%s],"seen":[{"shiftId":"%s","assigned":[%s]}]}"""
				.formatted(week.iso(), shift("new-1", week.wednesday(), ""), published, onShift("CREW_CHIEF"));
		mockMvc.perform(save(week.iso(), body, MockTokens.supervisor())).andExpect(status().isOk());

		JsonNode seen = draft(week.iso()).path("seen");
		assertThat(seen).hasSize(1);
		assertThat(seen.get(0).path("shiftId").asString()).isEqualTo(published.toString());
		assertThat(seen.get(0).path("assigned").get(0).path("role").asString()).isEqualTo("CREW_CHIEF");
		assertThat(seen.get(0).path("assigned").get(0).path("memberId").asString())
				.isEqualTo(MockTokens.MEMBER_ID.toString());

		mockMvc.perform(save(week.iso(), week(week.iso(), shift("new-1", week.wednesday(), "")), MockTokens.supervisor()))
				.andExpect(status().isOk());
		assertThat(draft(week.iso()).has("seen")).isFalse();
	}

	@Test
	@DisplayName("TC-SCRUM-65-25 a member sees only the week as last published, never the supervisor's draft")
	void aMemberNeverSeesTheDraft() throws Exception {
		Week week = nextWeek();
		mockMvc.perform(save(week.iso(), week(week.iso(), shift("new-1", week.wednesday(), onShift("CREW_MEMBER"))),
						MockTokens.supervisor()))
				.andExpect(status().isOk());

		mockMvc.perform(read(week.iso(), MockTokens.member())).andExpect(status().isForbidden());
		mockMvc.perform(save(week.iso(), week(week.iso()), MockTokens.member())).andExpect(status().isForbidden());
		mockMvc.perform(delete(DRAFTS + week.iso()).header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isForbidden());
		mockMvc.perform(get("/api/v1/piquetes").param("week", week.iso())
						.header(HttpHeaders.AUTHORIZATION, MockTokens.member()))
				.andExpect(status().isOk())
				.andExpect(jsonPath("$").isEmpty());
	}

	@Test
	@DisplayName("TC-SCRUM-170-01 \"Discard changes\" takes the draft away: the week is as last published")
	void discardTakesTheDraftAway() throws Exception {
		Week week = nextWeek();
		mockMvc.perform(save(week.iso(), week(week.iso(), shift("new-1", week.wednesday(), "")), MockTokens.supervisor()))
				.andExpect(status().isOk());

		mockMvc.perform(delete(DRAFTS + week.iso()).header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isNoContent());
		mockMvc.perform(read(week.iso(), MockTokens.supervisor())).andExpect(status().isNotFound());

		// Nothing to discard is not an error
		mockMvc.perform(delete(DRAFTS + week.iso()).header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isNoContent());
	}

	@Test
	@DisplayName("A draft is checked as a publication is, and is not saved when it could not be published")
	void aDraftIsCheckedAsAPublication() throws Exception {
		Week week = nextWeek();
		LocalDate nextWeekDay = week.wednesday().plusWeeks(1);
		mockMvc.perform(save(week.iso(), week(week.iso(), shift("new-1", nextWeekDay, "")), MockTokens.supervisor()))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[?(@.field == 'shifts[0].dutyDate')].code").value("not_in_week"));
		mockMvc.perform(save(week.iso(), week(nextWeek().iso()), MockTokens.supervisor()))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].field").value("week"))
				.andExpect(jsonPath("$.errors[0].code").value("not_path_week"));
		mockMvc.perform(read("2026-W60", MockTokens.supervisor()))
				.andExpect(status().isBadRequest())
				.andExpect(jsonPath("$.errors[0].code").value("invalid_week"));

		mockMvc.perform(read(week.iso(), MockTokens.supervisor())).andExpect(status().isNotFound());
	}

	@Test
	@DisplayName("Publishing the week takes the draft away; a week blocked by its conflicts keeps it, to be fixed")
	void publishingTakesTheDraftAway() throws Exception {
		Week blocked = nextWeek();
		String empty = week(blocked.iso(), shift("nobody", blocked.wednesday(), ""));
		mockMvc.perform(save(blocked.iso(), empty, MockTokens.supervisor())).andExpect(status().isOk());
		mockMvc.perform(post("/api/v1/schedule-publications").contentType(MediaType.APPLICATION_JSON).content(empty)
						.header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.status").value("BLOCKED"));
		assertThat(draft(blocked.iso()).path("shifts")).hasSize(1);

		// A week with nobody to check is published at once
		Week published = nextWeek();
		mockMvc.perform(save(published.iso(), week(published.iso()), MockTokens.supervisor()))
				.andExpect(status().isOk());
		mockMvc.perform(post("/api/v1/schedule-publications").contentType(MediaType.APPLICATION_JSON)
						.content(week(published.iso())).header(HttpHeaders.AUTHORIZATION, MockTokens.supervisor()))
				.andExpect(status().isAccepted())
				.andExpect(jsonPath("$.status").value("PUBLISHED"));
		mockMvc.perform(read(published.iso(), MockTokens.supervisor())).andExpect(status().isNotFound());
	}
}
