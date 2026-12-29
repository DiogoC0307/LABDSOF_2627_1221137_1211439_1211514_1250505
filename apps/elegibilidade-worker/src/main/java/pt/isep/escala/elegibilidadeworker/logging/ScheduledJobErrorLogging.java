package pt.isep.escala.elegibilidadeworker.logging;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.task.ThreadPoolTaskSchedulerCustomizer;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.springframework.stereotype.Component;

/**
 * Logs a {@code @Scheduled} job that fails without the exception messages (SCRUM-208): Spring's own handler writes
 * them, and PostgreSQL puts the whole rejected row in them. As with Spring's handler, the job runs again next time.
 */
@Component
class ScheduledJobErrorLogging implements ThreadPoolTaskSchedulerCustomizer {

	private static final Logger log = LoggerFactory.getLogger(ScheduledJobErrorLogging.class);

	@Override
	public void customize(ThreadPoolTaskScheduler scheduler) {
		scheduler.setErrorHandler(ScheduledJobErrorLogging::jobFailed);
	}

	private static void jobFailed(Throwable t) {
		if (log.isErrorEnabled()) {
			log.error("scheduled job failed exception={} at={}", SafeLogValues.exceptionClasses(t), SafeLogValues.place(t));
		}
	}
}
