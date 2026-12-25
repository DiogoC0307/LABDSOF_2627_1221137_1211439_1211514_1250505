package pt.isep.escala.escalaapi.extrahours;

import java.util.List;
import pt.isep.escala.escalaapi.validation.InvalidRequestException.InvalidField;

/** A reason or a comment: required, at most 500 characters, without the spaces around it. */
final class RequiredText {

	static final int MAX = 500;

	private RequiredText() {
	}

	/** The text to keep; when it is invalid, the field and a code are added to {@code errors}. */
	static String read(String field, String text, List<InvalidField> errors) {
		String stripped = text == null ? "" : text.strip();
		if (stripped.isEmpty()) {
			errors.add(new InvalidField(field, "required"));
		} else if (stripped.length() > MAX) {
			errors.add(new InvalidField(field, "too_long"));
		}
		return stripped;
	}
}
