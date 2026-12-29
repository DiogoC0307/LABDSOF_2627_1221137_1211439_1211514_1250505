package pt.isep.escala.elegibilidadeworker.logging;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SafeLogValuesTest {

	private static StackTraceElement frame(String className) {
		return new StackTraceElement(className, "run", "File.java", 7);
	}

	private static RuntimeException thrownAt(Throwable cause, String... classNames) {
		RuntimeException failure = new RuntimeException("with a value", cause);
		StackTraceElement[] frames = new StackTraceElement[classNames.length];
		for (int i = 0; i < frames.length; i++) {
			frames[i] = frame(classNames[i]);
		}
		failure.setStackTrace(frames);
		return failure;
	}

	@Test
	@DisplayName("TC-SCRUM-208-06 the place of a failure is where the first cause was thrown and the team's line that led to it")
	void placeIsThatOfTheFirstCause() {
		Throwable own = thrownAt(null, "pt.isep.escala.elegibilidadeworker.A", "org.library.B");
		Throwable library = thrownAt(null, "org.library.B", "org.library.C", "pt.isep.escala.elegibilidadeworker.A");

		assertThat(SafeLogValues.place(thrownAt(own, "org.library.Wrapper"))).isEqualTo("pt.isep.escala.elegibilidadeworker.A.run(File.java:7)");
		assertThat(SafeLogValues.place(library))
				.isEqualTo("org.library.B.run(File.java:7) <- pt.isep.escala.elegibilidadeworker.A.run(File.java:7)");
		assertThat(SafeLogValues.place(thrownAt(null, "org.library.B"))).isEqualTo("org.library.B.run(File.java:7)");
	}

	@Test
	@DisplayName("TC-SCRUM-208-06 when the first cause comes from another thread, the team's line is that of the exception around it")
	void placeWhenTheCauseIsFromAnotherThread() {
		Throwable connection = thrownAt(null, "org.library.Socket", "java.lang.Thread");

		assertThat(SafeLogValues.place(thrownAt(connection, "org.library.Pool", "pt.isep.escala.elegibilidadeworker.A")))
				.isEqualTo("org.library.Socket.run(File.java:7) <- pt.isep.escala.elegibilidadeworker.A.run(File.java:7)");
	}

	@Test
	@DisplayName("TC-SCRUM-208-06 a cause with no stack trace leaves the place of the exception around it, and none is unknown")
	void placeWithoutAStackTrace() {
		assertThat(SafeLogValues.place(thrownAt(thrownAt(null), "org.library.B"))).isEqualTo("org.library.B.run(File.java:7)");
		assertThat(SafeLogValues.place(thrownAt(null))).isEqualTo("unknown");
	}

	@Test
	@DisplayName("TC-SCRUM-208-06 the place never holds the message")
	void placeHasNoMessage() {
		String value = LogLeakSupport.marker();
		Throwable failure = catchThrowable(() -> LocalDate.parse(value));

		assertThat(failure).hasMessageContaining(value);
		assertThat(SafeLogValues.place(failure)).doesNotContain(value).contains("java.time.", "SafeLogValuesTest");
	}
}
