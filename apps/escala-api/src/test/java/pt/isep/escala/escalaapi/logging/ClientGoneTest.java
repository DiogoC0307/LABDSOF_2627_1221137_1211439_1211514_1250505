package pt.isep.escala.escalaapi.logging;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.Filter;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.apache.catalina.connector.ClientAbortException;
import org.apache.catalina.connector.Request;
import org.apache.catalina.connector.Response;
import org.apache.catalina.valves.ValveBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.servlet.context.AnnotationConfigServletWebServerApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.DispatcherServlet;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

/**
 * SCRUM-208: a phone that goes away in the middle of an answer is no failure of the API, and is not logged as one.
 * On a real Tomcat, which is what notices it, with only the classes that log errors.
 */
@ExtendWith(OutputCaptureExtension.class)
class ClientGoneTest {

	/** More than Tomcat keeps before it writes to the network, so it is written after the client is gone. */
	private static final List<String> LONG_ANSWER = Collections.nCopies(200_000, "synthetic text");

	private static CountDownLatch asked;
	private static CountDownLatch gone;
	private static CountDownLatch finished;
	private static Object reachedTomcat;

	private static void waitForTheClientToGo() {
		asked.countDown();
		await(gone);
	}

	private static void await(CountDownLatch latch) {
		try {
			assertThat(latch.await(20, TimeUnit.SECONDS)).isTrue();
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException(e);
		}
	}

	@RestController
	static class LongAnswer {

		@GetMapping("/json")
		List<String> json() {
			waitForTheClientToGo();
			return LONG_ANSWER;
		}
	}

	@EnableWebMvc
	static class Server {

		@Bean
		TomcatServletWebServerFactory tomcat() {
			TomcatServletWebServerFactory tomcat = new TomcatServletWebServerFactory(0);
			tomcat.addContextValves(new ValveBase(true) {
				@Override
				public void invoke(Request request, Response response) throws IOException, ServletException {
					getNext().invoke(request, response);
					reachedTomcat = request.getAttribute(RequestDispatcher.ERROR_EXCEPTION);
					finished.countDown();
				}
			});
			return tomcat;
		}

		@Bean
		DispatcherServlet dispatcherServlet() {
			return new DispatcherServlet();
		}

		/** Answers without Spring MVC, and wraps what goes wrong, as a library can. */
		@Bean
		Filter answersByItself() {
			return (request, response, chain) -> {
				if (!"/filter".equals(((HttpServletRequest) request).getRequestURI())) {
					chain.doFilter(request, response);
					return;
				}
				waitForTheClientToGo();
				try {
					response.getOutputStream().write(String.join(",", LONG_ANSWER).getBytes(StandardCharsets.UTF_8));
				} catch (IOException e) {
					throw new ServletException("wrapped", e);
				}
			};
		}
	}

	@BeforeEach
	void newRequest() {
		asked = new CountDownLatch(1);
		gone = new CountDownLatch(1);
		finished = new CountDownLatch(1);
		reachedTomcat = null;
	}

	/** Asks, and closes the connection before the answer, as a phone that loses the network or closes the app. */
	private static void askAndLeave(String path) throws IOException {
		try (var server = new AnnotationConfigServletWebServerApplicationContext(
				Server.class, LongAnswer.class, RequestErrorLogging.class, UnexpectedErrorFilter.class)) {
			try (Socket phone = new Socket("localhost", server.getWebServer().getPort())) {
				phone.setSoLinger(true, 0);
				phone.getOutputStream().write(("GET " + path + " HTTP/1.1\r\nHost: localhost\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
				await(asked);
			}
			gone.countDown();
			await(finished);
		}
	}

	@Test
	@DisplayName("TC-SCRUM-208-08 a client that goes away while its JSON is written is not logged as an error")
	void whileTheJsonIsWritten(CapturedOutput output) throws Exception {
		askAndLeave("/json");

		assertThat(output.getAll()).doesNotContain("request failed");
	}

	@Test
	@DisplayName("TC-SCRUM-208-08 a client that goes away while a filter answers is not logged, by this service or by Tomcat")
	void whileAFilterAnswers(CapturedOutput output) throws Exception {
		askAndLeave("/filter");

		assertThat(output.getAll()).doesNotContain("request failed");
		assertThat(reachedTomcat).as("the exception that Tomcat knows and does not log").isInstanceOf(ClientAbortException.class);
	}
}
