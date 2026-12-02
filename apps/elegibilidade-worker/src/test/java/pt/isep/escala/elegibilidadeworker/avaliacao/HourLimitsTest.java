package pt.isep.escala.elegibilidadeworker.avaliacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.BindException;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

class HourLimitsTest {

	private static final ObjectMapper JSON = new ObjectMapper();

	@Test
	@DisplayName("TC-SCRUM-169-01 the limits are read from escala.eligibility.*, a plain number being hours")
	void readFromConfiguration() {
		HourLimits limits = bind(properties());
		assertThat(limits.weeklyHours().of("PROFESSIONAL")).contains(Duration.ofHours(40));
		assertThat(limits.weeklyHours().of("VOLUNTEER")).contains(Duration.ofHours(24));
		assertThat(limits.extraHours().of("PROFESSIONAL")).contains(Duration.ofHours(10));
		assertThat(limits.extraHours().of("VOLUNTEER")).contains(Duration.ofHours(8));
	}

	@Test
	@DisplayName("TC-SCRUM-169-01 changing the volunteers' weekly limit in configuration changes the check, with no code change")
	void aChangedValueChangesTheCheck() {
		// 16 h this week and an 8 h slot on Saturday
		JsonNode slot = JSON.readTree("""
				{"slotId":"5f0c3a52-8d1e-4a5e-9a51-3a3c1f3b9d10","start":"2026-12-05T06:00:00Z","end":"2026-12-05T14:00:00Z"}
				""");
		JsonNode volunteer = JSON.readTree("""
				{"memberId":"00000000-0000-4000-8000-000000000001","serviceType":"VOLUNTEER","inActiveRoster":true,"withinAgeLimit":true,
				 "certifications":[],"licenceClasses":[],"unavailabilities":[],
				 "otherAssignments":[{"start":"2026-11-30T06:00:00Z","end":"2026-11-30T14:00:00Z"},
				                     {"start":"2026-12-02T06:00:00Z","end":"2026-12-02T14:00:00Z"}]}
				""");
		assertThat(EligibilityRules.violated(slot, volunteer, bind(properties()))).isEmpty();

		Map<String, String> tighter = properties();
		tighter.put("escala.eligibility.weekly-hours.volunteer", "20");
		assertThat(EligibilityRules.violated(slot, volunteer, bind(tighter))).containsExactly("RN12");
	}

	@Test
	@DisplayName("A missing or negative limit stops the worker from starting instead of checking with no limit")
	void aMissingOrNegativeLimitIsRefused() {
		Map<String, String> missing = properties();
		missing.remove("escala.eligibility.weekly-hours.professional");
		assertThatThrownBy(() -> bind(missing)).isInstanceOf(BindException.class);

		Map<String, String> negative = properties();
		negative.put("escala.eligibility.extra-hours.volunteer", "-1");
		assertThatThrownBy(() -> bind(negative)).isInstanceOf(BindException.class);
	}

	private static HourLimits bind(Map<String, String> properties) {
		return new Binder(new MapConfigurationPropertySource(properties))
				.bind("escala.eligibility", HourLimits.class)
				.orElseThrow(() -> new IllegalStateException("no limits bound"));
	}

	// The defaults of application.properties
	private static Map<String, String> properties() {
		Map<String, String> properties = new HashMap<>();
		properties.put("escala.eligibility.weekly-hours.professional", "40");
		properties.put("escala.eligibility.weekly-hours.volunteer", "24");
		properties.put("escala.eligibility.extra-hours.professional", "10");
		properties.put("escala.eligibility.extra-hours.volunteer", "8");
		return properties;
	}
}
