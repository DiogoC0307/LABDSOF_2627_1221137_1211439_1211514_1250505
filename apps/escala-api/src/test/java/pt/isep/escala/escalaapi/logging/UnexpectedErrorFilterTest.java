package pt.isep.escala.escalaapi.logging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import java.io.EOFException;
import java.io.IOException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.CannotCreateTransactionException;

@ExtendWith(OutputCaptureExtension.class)
class UnexpectedErrorFilterTest {

	private final MockHttpServletResponse response = new MockHttpServletResponse();

	private void run(FilterChain chain) throws ServletException, IOException {
		new UnexpectedErrorFilter().doFilter(new MockHttpServletRequest(), response, chain);
	}

	@Test
	@DisplayName("TC-SCRUM-208-07 an exception thrown by another filter is logged without the text and answers 500")
	void failureInAFilter(CapturedOutput output) throws Exception {
		String marker = LogLeakSupport.marker();
		run((request, unused) -> {
			throw new IOException("cannot read " + marker);
		});

		assertThat(response.getStatus()).isEqualTo(500);
		assertThat(output.getAll()).doesNotContain(marker).contains("request failed", "exception=java.io.IOException at=");
	}

	@Test
	@DisplayName("TC-SCRUM-208-08 a lost connection to the database is not taken for a client that went away")
	void lostDatabaseConnection(CapturedOutput output) throws Exception {
		run((request, unused) -> {
			throw new CannotCreateTransactionException("no transaction", new EOFException());
		});

		assertThat(response.getStatus()).isEqualTo(500);
		assertThat(output.getAll()).contains("request failed", "CannotCreateTransactionException <- java.io.EOFException at=");
	}

	@Test
	@DisplayName("TC-SCRUM-208-07 when the answer had already started, Tomcat gets an exception without the text or a cause")
	void failureAfterTheAnswerStarted(CapturedOutput output) {
		String marker = LogLeakSupport.marker();
		Throwable thrown = catchThrowable(() -> run((request, answer) -> {
			answer.flushBuffer();
			throw new ServletException("wrapper of " + marker, new IllegalStateException(marker));
		}));

		assertThat(thrown).isInstanceOf(ServletException.class).hasNoCause().hasMessage("the answer had already started");
		assertThat(output.getAll()).doesNotContain(marker).contains("exception=java.lang.IllegalStateException at=");
	}
}
