package pt.isep.escala.escalaapi.logging;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Stream;
import org.apache.catalina.connector.ClientAbortException;
import org.hibernate.exception.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageNotWritableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import pt.isep.escala.escalaapi.trace.TraceId;

/**
 * Logs a database failure, whose exception message carries the rejected row, with the constraint name and the
 * exception classes only (SCRUM-94), and answers 500 through /error, as JSON (SCRUM-88). An unreadable request
 * body is answered and logged the same way by validation/InvalidRequestHandler. An error with no handler is caught by
 * {@link UnexpectedErrorFilter}: a handler for every exception here would take the place of the more specific ones.
 */
@RestControllerAdvice
class RequestErrorLogging {

	private static final Logger log = LoggerFactory.getLogger(RequestErrorLogging.class);

	@ExceptionHandler(DataAccessException.class)
	void databaseFailure(DataAccessException e, HttpServletResponse response) throws IOException {
		if (log.isErrorEnabled()) {
			log.error("request failed in the database status=500 constraint={} exception={}",
					constraintName(e), SafeLogValues.exceptionClasses(e));
		}
		response.sendError(HttpStatus.INTERNAL_SERVER_ERROR.value());
	}

	/** Without this, Spring MVC logs the message, which holds the message of whatever failed (SCRUM-208). */
	@ExceptionHandler(HttpMessageNotWritableException.class)
	void unwritableAnswer(HttpMessageNotWritableException e, HttpServletResponse response) throws IOException {
		if (clientGone(e).isPresent()) {
			return;
		}
		logUnexpected(e);
		if (!response.isCommitted()) {
			response.sendError(HttpStatus.INTERNAL_SERVER_ERROR.value());
		}
	}

	/** The classes, the place in the code and the trace ID the client got in X-Trace-Id, never a message (SCRUM-208). */
	static void logUnexpected(Throwable t) {
		if (log.isErrorEnabled()) {
			log.error("request failed status=500 traceId={} exception={} at={}",
					SafeLogValues.uuidOrInvalid(TraceId.current()), SafeLogValues.exceptionClasses(t), SafeLogValues.place(t));
		}
	}

	/**
	 * What says that the client went away in the middle of the answer: a phone that lost the network or closed the app,
	 * and no failure of this service. Only the exceptions of writing an answer count: Spring's DisconnectedClientHelper
	 * also takes other lost connections for it, such as the one to the database, which must be logged.
	 */
	static Optional<IOException> clientGone(Throwable t) {
		return Stream.iterate(t, Objects::nonNull, Throwable::getCause)
				.filter(cause -> cause instanceof ClientAbortException || cause instanceof AsyncRequestNotUsableException)
				.map(IOException.class::cast)
				.reduce((outer, inner) -> inner);
	}

	private static String constraintName(Throwable t) {
		for (Throwable current = t; current != null; current = current.getCause()) {
			if (current instanceof ConstraintViolationException violation && violation.getConstraintName() != null) {
				return violation.getConstraintName();
			}
		}
		return "none";
	}
}
