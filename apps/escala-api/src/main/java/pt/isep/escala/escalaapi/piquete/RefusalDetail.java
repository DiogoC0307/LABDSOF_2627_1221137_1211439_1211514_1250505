package pt.isep.escala.escalaapi.piquete;

import java.time.DayOfWeek;
import java.time.Duration;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Why a cover or a swap is refused, as a code and its values, so that the app writes the sentence in the member's
 * language (SCRUM-199). It goes beside the English sentence, which stays for older clients.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
record RefusalDetail(String code, List<String> rules, DayOfWeek weekday, Long minutes,
		List<MemberRefusal> members) {

	/** A member of a swap the rules refuse, for the supervisor who approves it (SCRUM-229). */
	record MemberRefusal(String memberName, List<String> rules) {
	}

	static final RefusalDetail CHECK_PENDING = of("check_pending");

	static RefusalDetail of(String code) {
		return new RefusalDetail(code, null, null, null, null);
	}

	/** Refused by the rules; no codes when the check could not be made. */
	static RefusalDetail rules(List<String> rules) {
		return new RefusalDetail("rules", rules, null, null, null);
	}

	static RefusalDetail noDriver(DayOfWeek weekday) {
		return new RefusalDetail("no_driver", null, weekday, null, null);
	}

	static RefusalDetail tooSoon(Duration minimum) {
		return new RefusalDetail("too_soon", null, null, minimum.toMinutes(), null);
	}

	static RefusalDetail members(List<MemberRefusal> members) {
		return new RefusalDetail("members_refused", null, null, null, members);
	}
}
