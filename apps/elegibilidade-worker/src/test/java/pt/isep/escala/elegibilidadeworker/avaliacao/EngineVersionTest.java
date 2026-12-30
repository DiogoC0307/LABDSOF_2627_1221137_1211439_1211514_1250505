package pt.isep.escala.elegibilidadeworker.avaliacao;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Field;
import java.util.Arrays;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Every rule change needs a new ENGINE_VERSION (SCRUM-80, RF23), so an old evaluation can be explained with the rules
 * it had. This sees a rule added or removed. A rule whose code stays and whose behaviour changes is seen in review
 * (contracts/README.md).
 */
class EngineVersionTest {

	// The rules each version checks. Add a line for a new version; never change an old one.
	private static final Map<String, Set<String>> RULES_BY_VERSION = Map.of(
			"REGRAS_V1", Set.of("RN01", "RN05", "RN06"),
			"REGRAS_V2", Set.of("RN01", "RN02", "RN05", "RN06"),
			"REGRAS_V3", Set.of("RN01", "RN02", "RN05", "RN06", "RN12"),
			"REGRAS_V4", Set.of("RN01", "RN02", "RN03", "RN05", "RN06", "RN08", "RN12"),
			"REGRAS_V5", Set.of("RN01", "RN02", "RN03", "RN05", "RN06", "RN07", "RN08", "RN12"),
			"REGRAS_V6", Set.of("RN01", "RN02", "RN03", "RN05", "RN06", "RN07", "RN08", "RN12", "RN13", "RN14"),
			// The same rules; it also says which of them a supervisor may override (SCRUM-86)
			"REGRAS_V7", Set.of("RN01", "RN02", "RN03", "RN05", "RN06", "RN07", "RN08", "RN12", "RN13", "RN14"));

	@Test
	@DisplayName("TC-SCRUM-80-03 a rule added or removed needs a new version of the rules")
	void theVersionChangesWithTheRules() {
		Set<String> rules = Arrays.stream(EligibilityRules.class.getDeclaredFields())
				.map(Field::getName)
				.filter(name -> name.matches("RN\\d+"))
				.collect(Collectors.toSet());

		assertThat(RULES_BY_VERSION)
				.as("the rules changed: give EligibilityRules.ENGINE_VERSION a new version and add its line here")
				.containsEntry(EligibilityRules.ENGINE_VERSION, rules);
	}
}
