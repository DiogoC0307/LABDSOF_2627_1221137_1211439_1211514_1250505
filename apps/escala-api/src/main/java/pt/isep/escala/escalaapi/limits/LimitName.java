package pt.isep.escala.escalaapi.limits;

/** The four limits, each with its field in the request. */
enum LimitName {

	WEEKLY_PROFESSIONAL("weeklyHours", "professional"),
	WEEKLY_VOLUNTEER("weeklyHours", "volunteer"),
	EXTRA_PROFESSIONAL("extraHours", "professional"),
	EXTRA_VOLUNTEER("extraHours", "volunteer");

	private final String group;
	private final String serviceType;

	LimitName(String group, String serviceType) {
		this.group = group;
		this.serviceType = serviceType;
	}

	String group() {
		return group;
	}

	String serviceType() {
		return serviceType;
	}

	String field() {
		return group + "." + serviceType;
	}

	int of(HourLimits limits) {
		return switch (this) {
			case WEEKLY_PROFESSIONAL -> limits.weeklyHours().professional();
			case WEEKLY_VOLUNTEER -> limits.weeklyHours().volunteer();
			case EXTRA_PROFESSIONAL -> limits.extraHours().professional();
			case EXTRA_VOLUNTEER -> limits.extraHours().volunteer();
		};
	}
}
