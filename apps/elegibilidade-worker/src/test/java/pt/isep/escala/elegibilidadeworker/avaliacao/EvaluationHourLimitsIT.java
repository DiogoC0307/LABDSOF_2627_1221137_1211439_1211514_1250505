package pt.isep.escala.elegibilidadeworker.avaliacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.Message;
import org.springframework.amqp.core.MessageProperties;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.rabbitmq.RabbitMQContainer;
import pt.isep.escala.elegibilidadeworker.contract.Contracts;

/** The limits the admin set decide the check, and the evaluation keeps the ones it used (SCRUM-177, SCRUM-203, RF23, ADR 0022, ADR 0024). So are the approved extra hours, and the rules that can be overridden (SCRUM-86, ADR 0023). */
@SpringBootTest(properties = "spring.rabbitmq.dynamic=true")
@Testcontainers
class EvaluationHourLimitsIT {

	@Container
	@ServiceConnection
	static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

	@Container
	@ServiceConnection
	static RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.0-management-alpine");

	@Autowired
	RabbitTemplate rabbitTemplate;

	@Autowired
	JdbcTemplate jdbc;

	/**
	 * A volunteer with 13 h in the week, checked for an 11 h shift: 24 h, exactly the default weekly limit, 59 h after
	 * the other shift.
	 *
	 * @param limits the fields of the request with the limits, each followed by a comma
	 */
	private Map<String, Object> evaluated(String limits) {
		return evaluated(limits, "");
	}

	private Map<String, Object> evaluated(String limits, String extraHours) {
		UUID eventId = UUID.randomUUID();
		String pedido = """
				{"eventId":"%s","type":"AvaliacaoPedida","schemaVersion":1,"occurredAt":"%s","traceId":"limits-177",
				 "purpose":"SWAP","assignmentId":"%s",
				 "slot":{"slotId":"%s","start":"2026-12-04T08:00:00Z","end":"2026-12-04T19:00:00Z",
				         "requiredCertification":null,"requiredLicenceClass":null},%s
				 "candidate":{"memberId":"%s","serviceType":"VOLUNTEER","inActiveRoster":true,"withinAgeLimit":true,
				              "certifications":[],"licenceClasses":[],"unavailabilities":[],
				              "otherAssignments":[{"start":"2026-12-01T08:00:00Z","end":"2026-12-01T21:00:00Z"}]%s}}
				""".formatted(eventId, Instant.now(), UUID.randomUUID(), UUID.randomUUID(), limits, UUID.randomUUID(),
				extraHours);
		assertThat(Contracts.eventErrors("avaliacao-pedida.schema.json", pedido)).isEmpty();
		MessageProperties properties = new MessageProperties();
		properties.setContentType(MessageProperties.CONTENT_TYPE_JSON);
		rabbitTemplate.send("escala.events", "avaliacao.pedida",
				new Message(pedido.getBytes(StandardCharsets.UTF_8), properties));
		return await().atMost(Duration.ofSeconds(15)).until(() -> jdbc.queryForList("""
				SELECT result, violated_rules, weekly_limit_professional, weekly_limit_volunteer, extra_limit_professional,
				       extra_limit_volunteer, rest_after_volunteer_shift, rest_after_short_shift, rest_after_day_shift, rest_after_night_shift,
				       rest_after_full_day_shift, volunteer_shift_limit, overridable_rules, approved_extra_minutes FROM evaluation WHERE request_event_id = ?
				""", eventId), (List<Map<String, Object>> rows) -> !rows.isEmpty()).get(0);
	}

	@Test
	@DisplayName("TC-SCRUM-177-02 with a weekly limit of 20 h in the request, 24 h is refused with RN12, and the evaluation keeps the limits received")
	void receivedLimits() {
		assertThat(evaluated("""
				"hourLimits":{"weeklyHours":{"professional":38,"volunteer":20},"extraHours":{"professional":12,"volunteer":6}},
				""")).containsEntry("result", "INELIGIBLE").containsEntry("violated_rules", "RN12")
				.containsEntry("weekly_limit_professional", 38).containsEntry("weekly_limit_volunteer", 20)
				.containsEntry("extra_limit_professional", 12).containsEntry("extra_limit_volunteer", 6);
	}

	@Test
	@DisplayName("TC-SCRUM-177-02 a request without limits, as those queued during the deploy, uses the configured ones and keeps them")
	void withoutLimits() {
		assertThat(evaluated("")).containsEntry("result", "ELIGIBLE")
				.containsEntry("weekly_limit_professional", 40).containsEntry("weekly_limit_volunteer", 24)
				.containsEntry("extra_limit_professional", 10).containsEntry("extra_limit_volunteer", 8);
	}

	@Test
	@DisplayName("TC-SCRUM-203-02, 07 with a rest of 60 h and a volunteer shift limit of 11 h in the request, 59 h of rest is refused with RN07 and 11 h with RN14, and the evaluation keeps the values received")
	void receivedRestAndVolunteerShift() {
		assertThat(evaluated("""
				"minimumRest":{"afterVolunteerShift":60,"afterShortShift":12,"afterDayShift":25,"afterNightShift":49,"afterFullDayShift":71},
				"volunteerShiftLimit":11,
				""")).containsEntry("result", "INELIGIBLE").containsEntry("violated_rules", "RN07,RN14")
				.containsEntry("rest_after_volunteer_shift", 60).containsEntry("rest_after_short_shift", 12).containsEntry("rest_after_day_shift", 25)
				.containsEntry("rest_after_night_shift", 49).containsEntry("rest_after_full_day_shift", 71)
				.containsEntry("volunteer_shift_limit", 11);
	}

	@Test
	@DisplayName("TC-SCRUM-203-02, 07 a request without the rest nor the volunteer shift limit uses the configured ones and keeps them")
	void withoutRestNorVolunteerShift() {
		assertThat(evaluated("")).containsEntry("result", "ELIGIBLE")
				.containsEntry("rest_after_volunteer_shift", 11).containsEntry("rest_after_short_shift", 11).containsEntry("rest_after_day_shift", 24)
				.containsEntry("rest_after_night_shift", 48).containsEntry("rest_after_full_day_shift", 72)
				.containsEntry("volunteer_shift_limit", 12);
	}

	@Test
	@DisplayName("TC-SCRUM-86-04 24 h with a weekly limit of 20 h is refused with RN12, which can be overridden with 3 h of 8 already approved; the evaluation keeps both")
	void approvedExtraHours() {
		assertThat(evaluated("""
				"hourLimits":{"weeklyHours":{"professional":40,"volunteer":20},"extraHours":{"professional":10,"volunteer":8}},
				""", """
				,"approvedExtraHours":[{"monday":"2026-11-30","minutes":180}]
				""")).containsEntry("result", "INELIGIBLE").containsEntry("violated_rules", "RN12")
				.containsEntry("overridable_rules", "RN12").containsEntry("approved_extra_minutes", "2026-11-30=180");
	}
}
