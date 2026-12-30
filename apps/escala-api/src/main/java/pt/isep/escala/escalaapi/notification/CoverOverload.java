package pt.isep.escala.escalaapi.notification;

import java.math.BigDecimal;
import java.time.YearMonth;
import java.time.format.TextStyle;
import java.util.Locale;

import tools.jackson.databind.json.JsonMapper;

/**
 * What a cover overload warning says (SCRUM-83), as data, so that the app writes it in the supervisor's language
 * (SCRUM-199). It is stored as JSON in the notification's note; the warnings from before it hold a sentence.
 */
public record CoverOverload(String memberName, long covers, String month, BigDecimal average, BigDecimal multiple) {

	private static final JsonMapper JSON = JsonMapper.shared();

	private static final BigDecimal TWICE = BigDecimal.valueOf(2);

	/** The warning in this note, or null when it is one of the old sentences. */
	static CoverOverload read(String note) {
		return note != null && note.startsWith("{") ? JSON.readValue(note, CoverOverload.class) : null;
	}

	String stored() {
		return JSON.writeValueAsString(this);
	}

	/** "Ana Silva has covered 5 shifts in December, more than twice the corps' average (2). Consider asking ..." */
	public String sentence() {
		String times = multiple.compareTo(TWICE) == 0 ? "twice"
				: multiple.stripTrailingZeros().toPlainString() + " times";
		return "%s has covered %d %s in %s, more than %s the corps' average (%s). Consider asking other members."
				.formatted(memberName, covers, covers == 1 ? "shift" : "shifts",
						YearMonth.parse(month).getMonth().getDisplayName(TextStyle.FULL, Locale.ENGLISH), times,
						average.stripTrailingZeros().toPlainString());
	}
}
