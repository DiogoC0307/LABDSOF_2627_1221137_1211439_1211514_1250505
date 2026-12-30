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

	@Column(nullable = false)
	private int restAfterVolunteerShift;

	@Column(nullable = false)
	private int restAfterShortShift;

	@Column(nullable = false)
	private int restAfterDayShift;

	@Column(nullable = false)
	private int restAfterNightShift;

	@Column(nullable = false)
	private int restAfterFullDayShift;

	@Column(nullable = false)
	private int volunteerShiftLimit;

	// Of any limit, for the previous version after a rollback: this one reads who and when from the history
	@Column
	private UUID changedBy;

	@Column
	private Instant changedAt;

	protected HourLimitSettings() {
	}

	HourLimits limits() {
		return new HourLimits(new HourLimits.ByServiceType(weeklyProfessional, weeklyVolunteer),
				new HourLimits.ByServiceType(extraProfessional, extraVolunteer),
				new HourLimits.MinimumRest(restAfterVolunteerShift, restAfterShortShift, restAfterDayShift, restAfterNightShift,
						restAfterFullDayShift),
				new HourLimits.VolunteerShift(volunteerShiftLimit));
	}

	void apply(HourLimitChange change) {
		int hours = change.getNewValue();
		switch (change.getLimitName()) {
			case WEEKLY_PROFESSIONAL -> weeklyProfessional = hours;
			case WEEKLY_VOLUNTEER -> weeklyVolunteer = hours;
			case EXTRA_PROFESSIONAL -> extraProfessional = hours;
			case EXTRA_VOLUNTEER -> extraVolunteer = hours;
			case VOLUNTEER_SHIFT_LIMIT -> volunteerShiftLimit = hours;
			case REST_AFTER_VOLUNTEER_SHIFT -> restAfterVolunteerShift = hours;
			case REST_AFTER_SHORT_SHIFT -> restAfterShortShift = hours;
			case REST_AFTER_DAY_SHIFT -> restAfterDayShift = hours;
			case REST_AFTER_NIGHT_SHIFT -> restAfterNightShift = hours;
			case REST_AFTER_FULL_DAY_SHIFT -> restAfterFullDayShift = hours;
		}
		changedBy = change.getChangedBy();
		changedAt = change.getChangedAt();
	}
}
