package pt.isep.escala.elegibilidadeworker.avaliacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.HashMap;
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

class MinimumRestTest {

	private static final String PREFIX = "escala.eligibility.minimum-rest";

	private static final ObjectMapper JSON = new ObjectMapper();

	@Test
	@DisplayName("TC-SCRUM-160-10 the rests are read from escala.eligibility.minimum-rest.*, a plain number being hours")
	void readFromConfiguration() {
		assertThat(bind(properties())).isEqualTo(new MinimumRest(Duration.ofHours(11), Duration.ofHours(11), Duration.ofHours(24),
				Duration.ofHours(48), Duration.ofHours(72)));
	}

	@Test
	@DisplayName("TC-SCRUM-160-10 a missing rest stops the worker from starting")
	void aMissingRest() {
		Map<String, String> missing = properties();
		missing.remove(PREFIX + ".after-night-shift");
		assertThatThrownBy(() -> bind(missing)).isInstanceOf(BindException.class);
	}

	@ParameterizedTest
	@ValueSource(strings = { "-1", "0", "73", "90m" })
	@DisplayName("TC-SCRUM-160-10, TC-SCRUM-203-03 a rest under 1 h, not in whole hours, or over the 72 h of shifts that are sent, stops the worker from starting")
	void aRestOutOfRange(String hours) {
		Map<String, String> invalid = properties();
		invalid.put(PREFIX + ".after-full-day-shift", hours);
		assertThatThrownBy(() -> bind(invalid)).isInstanceOf(BindException.class);
	}

	@ParameterizedTest
	@ValueSource(strings = { "1", "72" })
	@DisplayName("TC-SCRUM-203-03 a configured rest of 1 h and of 72 h is accepted")
	void theBounds(String hours) {
		Map<String, String> bounds = properties();
		bounds.put(PREFIX + ".after-short-shift", hours);
		assertThat(bind(bounds).afterShortShift()).isEqualTo(Duration.ofHours(Long.parseLong(hours)));
	}

	@Test
	@DisplayName("TC-SCRUM-203-02 the rests sent with the request are used, and the configured ones when it has none")
	void receivedRests() {
		MinimumRest configured = bind(properties());
		assertThat(configured.orReceived(JSON.readTree("""
				{"afterVolunteerShift":2,"afterShortShift":1,"afterDayShift":25,"afterNightShift":49,"afterFullDayShift":72}
				"""))).isEqualTo(new MinimumRest(Duration.ofHours(2), Duration.ofHours(1), Duration.ofHours(25), Duration.ofHours(49),
				Duration.ofHours(72)));

		assertThat(configured.orReceived(JSON.readTree("{}").path("minimumRest"))).isSameAs(configured);
	}

	@ParameterizedTest
	@ValueSource(strings = { "null", "{}", "{\"afterShortShift\":11,\"afterDayShift\":24,\"afterNightShift\":48,\"afterFullDayShift\":72}",
			"{\"afterVolunteerShift\":11,\"afterShortShift\":11,\"afterDayShift\":24,\"afterNightShift\":48}",
			"{\"afterVolunteerShift\":11,\"afterShortShift\":0,\"afterDayShift\":24,\"afterNightShift\":48,\"afterFullDayShift\":72}",
			"{\"afterVolunteerShift\":11,\"afterShortShift\":11,\"afterDayShift\":1.5,\"afterNightShift\":48,\"afterFullDayShift\":72}",
			"{\"afterVolunteerShift\":11,\"afterShortShift\":11,\"afterDayShift\":24,\"afterNightShift\":48,\"afterFullDayShift\":73}" })
	@DisplayName("TC-SCRUM-203-02 rests that don't follow the contract are a malformed event, never a check with other rests")
	void malformedRests(String received) {
		MinimumRest configured = bind(properties());
		JsonNode rests = JSON.readTree(received);
		assertThatThrownBy(() -> configured.orReceived(rests)).isInstanceOf(MalformedEventException.class);
	}

	private static MinimumRest bind(Map<String, String> properties) {
		return new Binder(new MapConfigurationPropertySource(properties)).bind(PREFIX, MinimumRest.class).get();
	}

	// The defaults of application.properties
	private static Map<String, String> properties() {
		Map<String, String> properties = new HashMap<>();
		properties.put(PREFIX + ".after-volunteer-shift", "11");
		properties.put(PREFIX + ".after-short-shift", "11");
		properties.put(PREFIX + ".after-day-shift", "24");
		properties.put(PREFIX + ".after-night-shift", "48");
		properties.put(PREFIX + ".after-full-day-shift", "72");
		return properties;
	}
}
