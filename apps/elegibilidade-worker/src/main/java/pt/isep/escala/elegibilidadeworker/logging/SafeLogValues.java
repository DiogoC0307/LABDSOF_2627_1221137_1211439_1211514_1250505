package pt.isep.escala.elegibilidadeworker.logging;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * What a log line may say about a failure: exception messages often carry the value that failed (an invalid
 * date, a rejected row), so only the class names and the place in the code are written (SCRUM-94, SCRUM-208).
 */
public final class SafeLogValues {

	private SafeLogValues() {
	}

	/** The class names of the exception and its causes, e.g. {@code A <- B}, without their messages. */
	public static String exceptionClasses(Throwable t) {
		List<String> names = new ArrayList<>();
		for (Throwable current = t; current != null && names.size() < 10; current = current.getCause()) {
			names.add(current.getClass().getName());
			if (current.getCause() == current) {
				break;
			}
		}
		return String.join(" <- ", names);
	}

	/**
	 * Where the failure happened: the line that threw the first cause and, when that is not the team's code, the line
	 * of the team's code closest to it, e.g. {@code LocalDate.parse(LocalDate.java:428) <- Risk.read(Risk.java:12)}.
	 */
	public static String place(Throwable t) {
		StackTraceElement thrown = null;
		StackTraceElement own = null;
		Throwable current = t;
		for (int depth = 0; current != null && depth < 10; depth++) {
			StackTraceElement[] frames = current.getStackTrace();
			if (frames.length > 0) {
				thrown = frames[0];
			}
			// a cause thrown in another thread (a database connection) has no line of the team's code: the outer one does
			own = Arrays.stream(frames).filter(SafeLogValues::isOwn).findFirst().orElse(own);
			current = current.getCause();
		}
		if (thrown == null) {
			return "unknown";
		}
		return own == null || own.equals(thrown) ? thrown.toString() : thrown + " <- " + own;
	}

	private static boolean isOwn(StackTraceElement frame) {
		return frame.getClassName().startsWith(LibraryLogFilter.OWN_PACKAGES);
	}

	/** The value if it is a UUID, otherwise {@code invalid}: an ID field may hold anything a sender put there. */
	public static String uuidOrInvalid(String value) {
		if (value == null || value.isBlank()) {
			return "missing";
		}
		try {
			return UUID.fromString(value).toString();
		} catch (IllegalArgumentException e) {
			return "invalid";
		}
	}
}
