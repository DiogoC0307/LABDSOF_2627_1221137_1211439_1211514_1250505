package pt.isep.escala.escalaapi.limits;

/** The corps' limits on a member's hours in a week, by service type (ADR 0022). */
public record HourLimits(ByServiceType weeklyHours, ByServiceType extraHours) {

	public record ByServiceType(int professional, int volunteer) {
	}
}
