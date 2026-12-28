package pt.isep.escala.escalaapi.extrahours;

import java.util.Locale;

/** 409: the request is no longer in the state the caller saw. */
class ExtraHoursRefused extends RuntimeException {

	enum Refusal {
		/** The end was already added. */
		NOT_IN_PROGRESS,
		/** Not rejected, or already contested: a request is contested once. */
		CANNOT_CONTEST,
		/** The member registered this time again after the rejection. */
		TIME_TAKEN,
		/** Already decided, or changed since the supervisor read it. */
		NOT_WAITING;

		String code() {
			return name().toLowerCase(Locale.ROOT);
		}
	}

	private final Refusal refusal;

	ExtraHoursRefused(Refusal refusal) {
		super(refusal.code());
		this.refusal = refusal;
	}

	Refusal refusal() {
		return refusal;
	}
}
