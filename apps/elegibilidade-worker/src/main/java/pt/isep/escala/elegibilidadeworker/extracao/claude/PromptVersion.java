package pt.isep.escala.elegibilidadeworker.extracao.claude;

import java.util.Locale;

/** The versions of the prompt of {@link ClaudeCliExtractor}. The text of each one is frozen (see its hash test). */
public enum PromptVersion {

	/** The prompt measured in SCRUM-38, used by the product until 2026-12-24. */
	V0,

	/** v0 plus the night convention and the ones marked SCRUM-157 in the README of the datasets, written after the results of v0. */
	V1,

	/** v1 plus three conventions that prevail over the lines they contradict (SCRUM-201), written after the results of v1. */
	V2;

	/** The prompt of the product: v2 since 2026-12-24, decided by the PO on the results of SCRUM-201 (ADR 0016). */
	public static final PromptVersion PRODUCT = V2;

	public static PromptVersion of(String label) {
		for (PromptVersion version : values()) {
			if (version.label().equals(label)) {
				return version;
			}
		}
		throw new IllegalArgumentException("unknown prompt version " + label + "; use v0, v1 or v2");
	}

	public String label() {
		return name().toLowerCase(Locale.ROOT);
	}
}
