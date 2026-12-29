package pt.isep.escala.escalaapi.logging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** SCRUM-208: an answer that cannot be written, which Spring MVC logs with the message of the failure. */
@ExtendWith(OutputCaptureExtension.class)
class RequestErrorLoggingTest {

	private static final String MARKER = LogLeakSupport.marker();

	private final MockMvc mockMvc = MockMvcBuilders.standaloneSetup(new UnwritableAnswer())
			.setControllerAdvice(new RequestErrorLogging()).build();

	@RestController
	static class UnwritableAnswer {

		public record Answer(String text) {

			@Override
			public String text() {
				throw new IllegalStateException("cannot write " + this.text);
			}
		}

		@GetMapping("/unwritable")
		Answer answer() {
			return new Answer(MARKER);
		}
	}

	@Test
	@DisplayName("TC-SCRUM-208-04 an answer that cannot be written is logged without the text and answers 500")
	void unwritableAnswerIsLoggedWithoutTheText(CapturedOutput output) throws Exception {
		mockMvc.perform(get("/unwritable")).andExpect(status().isInternalServerError());

		assertThat(output.getAll()).doesNotContain(MARKER)
				.contains("request failed", "status=500", "<- java.lang.IllegalStateException", "UnwritableAnswer$Answer.text(");
	}
}
