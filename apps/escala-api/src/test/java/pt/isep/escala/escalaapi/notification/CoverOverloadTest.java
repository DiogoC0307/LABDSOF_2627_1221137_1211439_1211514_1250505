package pt.isep.escala.escalaapi.notification;

import java.math.BigDecimal;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** A cover overload warning kept as data in the note, so that the app writes it in either language (SCRUM-199). */
class CoverOverloadTest {

	@Test
	@DisplayName("TC-SCRUM-199-04 a warning is read back with the values it was stored with")
	void readsWhatItStored() {
		CoverOverload overload = new CoverOverload("Inês \"Nê\" Sá", 5, "2026-12", new BigDecimal("2.3"),
				new BigDecimal("2.0"));

		assertThat(CoverOverload.read(overload.stored())).isEqualTo(overload);
	}

	@Test
	@DisplayName("TC-SCRUM-199-04 a warning from before is a sentence, with no data")
	void anOldSentenceHasNoData() {
		assertThat(CoverOverload.read("Ana Silva has covered 5 shifts in December.")).isNull();
		assertThat(CoverOverload.read(null)).isNull();
	}
}
