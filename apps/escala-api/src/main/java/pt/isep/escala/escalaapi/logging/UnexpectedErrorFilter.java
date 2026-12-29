package pt.isep.escala.escalaapi.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Optional;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.filter.ServerHttpObservationFilter;

/**
 * The last stop of an exception that no handler caught, in a controller or in a filter (SCRUM-208). Past this point
 * Tomcat logs it with its message and the messages of its causes, which may hold what a member wrote. Here it is
 * logged without them and answered 500 through /error, with the same JSON body as before (SCRUM-88).
 * <p>
 * It runs right after {@code TraceIdFilter} and the metrics filter, so the line has the trace ID.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
class UnexpectedErrorFilter extends OncePerRequestFilter {

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		try {
			filterChain.doFilter(request, response);
		} catch (IOException | ServletException | RuntimeException e) {
			Optional<IOException> clientGone = RequestErrorLogging.clientGone(e);
			if (clientGone.isPresent()) {
				throw clientGone.get(); // Tomcat knows this one, and does not log it
			}
			Throwable failure = e instanceof ServletException && e.getCause() != null ? e.getCause() : e;
			RequestErrorLogging.logUnexpected(failure);
			// http_server_requests_seconds keeps the class of the exception in its tag
			ServerHttpObservationFilter.findObservationContext(request).ifPresent(context -> context.setError(failure));
			if (response.isCommitted()) {
				// Tomcat must still cut the connection, or the client takes half an answer for a whole one
				throw new ServletException("the answer had already started"); // NOSONAR the cause would be logged by Tomcat
			}
			response.sendError(HttpStatus.INTERNAL_SERVER_ERROR.value());
		}
	}
}
