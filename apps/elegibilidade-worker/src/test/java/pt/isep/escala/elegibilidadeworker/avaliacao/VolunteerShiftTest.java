package pt.isep.escala.elegibilidadeworker.avaliacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.context.properties.bind.BindException;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import pt.isep.escala.elegibilidadeworker.messaging.MalformedEventException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

class VolunteerShiftTest {

	private static final String PREFIX = "escala.eligibility.volunteer-shift";

	private static final ObjectMapper JSON = new ObjectMapper();

	private static final VolunteerShift CONFIGURED = new VolunteerShift(Duration.ofHours(12));

	@ParameterizedTest
	@ValueSource(ints = { 1, 12, 24 })
	@DisplayName("TC-SCRUM-179-04 the limit is read from escala.eligibility.volunteer-shift.limit, a plain number being hours")
	void readFromConfiguration(int hours) {
		assertThat(bind(Map.of(PREFIX + ".limit", String.valueOf(hours))))
				.isEqualTo(new VolunteerShift(Duration.ofHours(hours)));
	}

	@Test
	@DisplayName("TC-SCRUM-179-04 a missing limit stops the worker from starting")
	void aMissingLimit() {
		Map<String, String> missing = Map.of();
		assertThatThrownBy(() -> bind(missing)).isInstanceOf(BindException.class);
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "-1", "0", "25", "1.5", "90m" })
	@DisplayName("TC-SCRUM-179-04 a limit that is empty, not whole hours, under 1 or over 24 stops the worker from starting")
	void anInvalidLimit(String limit) {
		Map<String, String> invalid = Map.of(PREFIX + ".limit", limit);
		assertThatThrownBy(() -> bind(invalid)).isInstanceOf(BindException.class);
	}

	@ParameterizedTest
	@ValueSource(ints = { 1, 24 })
	@DisplayName("TC-SCRUM-203-07 the limit sent with the request is used")
	void receivedLimit(int hours) {
		assertThat(CONFIGURED.orReceived(JSON.readTree(String.valueOf(hours))))
				.isEqualTo(new VolunteerShift(Duration.ofHours(hours)));
	}

	@Test
	@DisplayName("TC-SCRUM-203-07 a request without the limit uses the configured one")
	void withoutALimit() {
		assertThat(CONFIGURED.orReceived(JSON.readTree("{}").path("volunteerShiftLimit"))).isSameAs(CONFIGURED);
	}

	@ParameterizedTest
	@ValueSource(strings = { "null", "\"12\"", "1.5", "0", "25" })
	@DisplayName("TC-SCRUM-203-07 a limit that doesn't follow the contract is a malformed event")
	void malformedLimit(String received) {
		JsonNode limit = JSON.readTree(received);
		assertThatThrownBy(() -> CONFIGURED.orReceived(limit)).isInstanceOf(MalformedEventException.class);
	}

	// As Spring Boot binds it when the worker starts
	private static VolunteerShift bind(Map<String, String> properties) {
		return new Binder(new MapConfigurationPropertySource(properties)).bindOrCreate(PREFIX, VolunteerShift.class);
	}
}
