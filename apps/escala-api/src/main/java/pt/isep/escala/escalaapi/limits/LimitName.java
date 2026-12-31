package pt.isep.escala.escalaapi.limits;

import java.util.function.ToIntFunction;

/** Each limit, with its field in the request and the most hours it may have. */
enum LimitName {

	// Per week, and a week has 168 hours
	WEEKLY_PROFESSIONAL("weeklyHours", "professional", 168, limits -> limits.weeklyHours().professional()),
	WEEKLY_VOLUNTEER("weeklyHours", "volunteer", 168, limits -> limits.weeklyHours().volunteer()),
	EXTRA_PROFESSIONAL("extraHours", "professional", 168, limits -> limits.extraHours().professional()),
	EXTRA_VOLUNTEER("extraHours", "volunteer", 168, limits -> limits.extraHours().volunteer()),
	VOLUNTEER_SHIFT_LIMIT("volunteerShift", "shorterThan", 24, limits -> limits.volunteerShift().shorterThan()),
	// The checks carry the shifts within 3 days of the slot: a longer rest could not be checked
	REST_AFTER_VOLUNTEER_SHIFT(LimitName.MINIMUM_REST, "afterVolunteerShift", 72,
			limits -> limits.minimumRest().afterVolunteerShift()),
	REST_AFTER_SHORT_SHIFT(LimitName.MINIMUM_REST, "afterShortShift", 72, limits -> limits.minimumRest().afterShortShift()),
	REST_AFTER_DAY_SHIFT(LimitName.MINIMUM_REST, "afterDayShift", 72, limits -> limits.minimumRest().afterDayShift()),
	REST_AFTER_NIGHT_SHIFT(LimitName.MINIMUM_REST, "afterNightShift", 72, limits -> limits.minimumRest().afterNightShift()),
	REST_AFTER_FULL_DAY_SHIFT(LimitName.MINIMUM_REST, "afterFullDayShift", 72,
			limits -> limits.minimumRest().afterFullDayShift());

	static final int MIN_HOURS = 1;

	private static final String MINIMUM_REST = "minimumRest";

	private final String group;
	private final String key;
	private final int maxHours;
	private final ToIntFunction<HourLimits> value;

	LimitName(String group, String key, int maxHours, ToIntFunction<HourLimits> value) {
		this.group = group;
		this.key = key;
		this.maxHours = maxHours;
		this.value = value;
	}

	String group() {
		return group;
	}

	String key() {
		return key;
	}

	String field() {
		return group + "." + key;
	}

	int maxHours() {
		return maxHours;
	}

	/** Whether it is in the Minimum rest section of the Settings page; the others are in Hour limits. */
	boolean isMinimumRest() {
		return MINIMUM_REST.equals(group);
	}

	/** Whether a request may leave its group out, as a page opened before SCRUM-203 does. */
	boolean isOptional() {
		return this == VOLUNTEER_SHIFT_LIMIT || isMinimumRest();
	}

	int of(HourLimits limits) {
		return value.applyAsInt(limits);
	}
}
