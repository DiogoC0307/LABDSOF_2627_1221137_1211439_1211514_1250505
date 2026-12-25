package pt.isep.escala.escalaapi.piquete;

import java.util.List;

/**
 * The sentence for a rule code (RF22). The worker sends the code; the API shows this template, never free text from
 * the event.
 */
final class RuleReasons {

	private RuleReasons() {
	}

	static String text(List<String> codes) {
		if (codes == null || codes.isEmpty()) {
			return "The eligibility rules refuse this assignment.";
		}
		StringBuilder sentence = new StringBuilder();
		for (String code : codes) {
			if (!sentence.isEmpty()) {
				sentence.append(' ');
			}
			sentence.append(one(code));
		}
		return sentence.toString();
	}

	private static String one(String code) {
		return switch (code) {
			case "RN01" -> "Not on the active roster.";
			case "RN02" -> "No valid TAS on the day of the shift.";
			case "RN03" -> "No valid driving licence of the class this vehicle needs on the day of the shift.";
			case "RN05" -> "Already on another shift then.";
			case "RN06" -> "Unavailable then.";
			case "RN07" -> "Not enough rest between this shift and another one.";
			case "RN08" -> "Past the active-roster age limit.";
			case "RN12" -> "Over the weekly hours limit with this shift.";
			case "RN13" -> "On a night shift the night before or after.";
			case "RN14" -> "Shift too long for a volunteer.";
			default -> code;
		};
	}
}
