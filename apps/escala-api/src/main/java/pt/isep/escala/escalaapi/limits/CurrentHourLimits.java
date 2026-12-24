package pt.isep.escala.escalaapi.limits;

/** The limits in force now, sent to the worker with each check (ADR 0008). */
@FunctionalInterface
public interface CurrentHourLimits {

	HourLimits current();
}
