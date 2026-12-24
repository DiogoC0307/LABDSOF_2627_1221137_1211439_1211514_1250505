package pt.isep.escala.elegibilidadeworker.extracao.claude;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import pt.isep.escala.elegibilidadeworker.extracao.baseline.DayParts;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/** TC-SCRUM-157-01 and TC-SCRUM-201-01: the versions of the prompt, frozen, and what v1 and v2 add. No model is called. */
class ExtractionPromptTest {

	private static final ObjectMapper MAPPER = JsonMapper.builder().build();

	private static String prompt(PromptVersion version) {
		return new ExtractionPrompt(DayParts.DEFAULT, version).systemPrompt();
	}

	@ParameterizedTest
	@CsvSource({ "V0,99b9e7e6db4cf6433e4942b7803abefb4ca0f305aaffa1fffd08029f1c5c51d2", "V1,2419576dfad81d606cc73b81cef40ad43b498a2dc86905a0044e5264d86b12cb",
			"V2,b41d619bd5bd48a1625bd8317c7cc693c62cb0126e41c9343f2b4933294e0544" })
	@DisplayName("TC-SCRUM-157-01, TC-SCRUM-201-01 the text of each version is frozen: a change is a new version, never an edit")
	void frozen(PromptVersion version, String sha256) throws Exception {
		byte[] hash = MessageDigest.getInstance("SHA-256").digest(prompt(version).getBytes(StandardCharsets.UTF_8));
		assertThat(HexFormat.of().formatHex(hash)).isEqualTo(sha256);
	}

	@Test
	@DisplayName("TC-SCRUM-157-01 v1 is v0 plus the night convention and the conventions marked SCRUM-157, and nothing else")
	void whatV1Adds() {
		List<String> v0 = prompt(PromptVersion.V0).lines().toList();
		List<String> v1 = prompt(PromptVersion.V1).lines().toList();
		List<String> added = v1.stream().filter(line -> !v0.contains(line)).toList();

		assertThat(v1.stream().filter(line -> !added.contains(line)).toList()).isEqualTo(v0);
		assertThat(added).hasSize(7);
		assertThat(added.get(0)).contains("startDate and endDate are BOTH that day", "startTime 20:00", "endTime 08:00");
		assertThat(added.get(1)).startsWith("- proximas N semanas starts tomorrow");
		assertThat(added.get(2)).startsWith("- proximos N meses starts tomorrow");
		assertThat(added.get(3)).startsWith("- Both start tomorrow also when the message names a weekday")
				.contains("still starts on the reference date");
		assertThat(added.get(4)).startsWith("- proximos N fins de semana is one period per weekend");
		assertThat(added.get(5)).startsWith("- proximo mes is the next calendar month");
		assertThat(added.get(6)).startsWith("- ate as followed by an hour").contains("00:00");
	}

	@Test
	@DisplayName("TC-SCRUM-201-01 v2 is v1 plus the three conventions of SCRUM-201, which prevail over the lines above, and nothing else")
	void whatV2Adds() {
		List<String> v1 = prompt(PromptVersion.V1).lines().toList();
		List<String> v2 = prompt(PromptVersion.V2).lines().toList();
		List<String> added = v2.stream().filter(line -> !v1.contains(line)).toList();

		assertThat(v2.stream().filter(line -> !added.contains(line)).toList()).isEqualTo(v1);
		assertThat(added).hasSize(4);
		assertThat(added.get(0)).isEqualTo("The next three conventions prevail over every line above that contradicts them:");
		assertThat(added.get(1)).startsWith("- depois das or a partir das followed by an hour, with no end")
				.contains("endTime is 23:59", "endDate does not change", "noite with no hour keeps its own window");
		assertThat(added.get(2)).startsWith("- A weekday in proximo mes, or in a month given by its name")
				.contains("starts on the first day of that month, not on the reference date");
		assertThat(added.get(3)).startsWith("- When the author can serve except on a day")
				.contains("return the period of the day they cannot serve");
		// after every convention of v1, so that nothing below contradicts them
		assertThat(v2.indexOf(added.get(0))).isEqualTo(v1.indexOf(v1.stream().filter(l -> l.startsWith("- ate as followed by an hour")).findFirst().orElseThrow()) + 1);
	}

	@ParameterizedTest
	@EnumSource(PromptVersion.class)
	@DisplayName("TC-SCRUM-157-01, TC-SCRUM-201-01 zero-shot: no message of the three evaluation datasets is in the prompt, with or without accents")
	void zeroShot(PromptVersion version) throws IOException {
		String prompt = plain(prompt(version));
		assertThat(prompt).doesNotContain("\"").doesNotContain("example");
		for (String file : List.of("unavailability.jsonl", "unavailability-v1.jsonl", "unavailability-v2.jsonl")) {
			List<String> messages = messages(file);
			assertThat(messages).as(file).isNotEmpty().allSatisfy(message -> assertThat(prompt).doesNotContain(message));
		}
	}

	@Test
	@DisplayName("TC-SCRUM-157-01 only v0, v1 and v2 exist, and the product uses v1 (PO, 2026-12-24)")
	void versions() {
		assertThat(PromptVersion.of("v0")).isEqualTo(PromptVersion.V0);
		assertThat(PromptVersion.of("v1")).isEqualTo(PromptVersion.V1);
		assertThat(PromptVersion.of("v2")).isEqualTo(PromptVersion.V2);
		assertThatThrownBy(() -> PromptVersion.of("v3")).isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining("use v0, v1 or v2");
		assertThat(ClaudeCliExtractor.Settings.defaults().prompt()).isEqualTo(PromptVersion.V1);
	}

	private static List<String> messages(String file) throws IOException {
		try (InputStream in = ExtractionPromptTest.class.getResourceAsStream("/ai-eval/" + file)) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().filter(line -> !line.isBlank())
					.map(line -> plain(MAPPER.readTree(line).get("input").asString())).filter(text -> !text.isBlank())
					.toList();
		}
	}

	private static String plain(String text) {
		return Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).strip();
	}
}
