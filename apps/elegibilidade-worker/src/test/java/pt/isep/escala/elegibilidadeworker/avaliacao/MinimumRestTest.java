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

class MinimumRestTest {

	private static final String PREFIX = "escala.eligibility.minimum-rest";

	@Test
	@DisplayName("TC-SCRUM-160-10 the rests are read from escala.eligibility.minimum-rest.*, a plain number being hours")
	void readFromConfiguration() {
		assertThat(bind(properties())).isEqualTo(new MinimumRest(Duration.ofHours(11), Duration.ofHours(24),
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
	@ValueSource(strings = { "-1", "73" })
	@DisplayName("TC-SCRUM-160-10 a negative rest, or one over the 72 h of shifts that are sent, stops the worker from starting")
	void aRestOutOfRange(String hours) {
		Map<String, String> invalid = properties();
		invalid.put(PREFIX + ".after-full-day-shift", hours);
		assertThatThrownBy(() -> bind(invalid)).isInstanceOf(BindException.class);
	}

	private static MinimumRest bind(Map<String, String> properties) {
		return new Binder(new MapConfigurationPropertySource(properties)).bind(PREFIX, MinimumRest.class).get();
	}

	// The defaults of application.properties
	private static Map<String, String> properties() {
		Map<String, String> properties = new HashMap<>();
		properties.put(PREFIX + ".after-short-shift", "11");
		properties.put(PREFIX + ".after-day-shift", "24");
		properties.put(PREFIX + ".after-night-shift", "48");
		properties.put(PREFIX + ".after-full-day-shift", "72");
		return properties;
	}
}
