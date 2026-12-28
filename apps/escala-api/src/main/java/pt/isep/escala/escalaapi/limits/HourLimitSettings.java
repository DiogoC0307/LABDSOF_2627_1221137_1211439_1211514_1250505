package pt.isep.escala.escalaapi.limits;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** The one row with the corps' limits, and who changed them last. V28 creates it, so it always exists. */
@Entity
@Table(name = "hour_limits")
class HourLimitSettings {

	static final int THE_ROW = 1;

	@Id
	private int id;

	@Column(nullable = false)
	private int weeklyProfessional;

	@Column(nullable = false)
	private int weeklyVolunteer;

	@Column(nullable = false)
	private int extraProfessional;

	@Column(nullable = false)
	private int extraVolunteer;

	private UUID changedBy;

	private Instant changedAt;

	protected HourLimitSettings() {
	}

	HourLimits limits() {
		return new HourLimits(new HourLimits.ByServiceType(weeklyProfessional, weeklyVolunteer),
				new HourLimits.ByServiceType(extraProfessional, extraVolunteer));
	}

	UUID getChangedBy() {
		return changedBy;
	}

	Instant getChangedAt() {
		return changedAt;
	}

	void change(HourLimits limits, UUID by, Instant at) {
		weeklyProfessional = limits.weeklyHours().professional();
		weeklyVolunteer = limits.weeklyHours().volunteer();
		extraProfessional = limits.extraHours().professional();
		extraVolunteer = limits.extraHours().volunteer();
		changedBy = by;
		changedAt = at;
	}
}
