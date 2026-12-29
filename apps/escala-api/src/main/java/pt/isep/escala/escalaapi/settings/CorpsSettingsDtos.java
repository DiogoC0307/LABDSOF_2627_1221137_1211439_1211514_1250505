package pt.isep.escala.escalaapi.settings;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import pt.isep.escala.escalaapi.member.Rank;

/**
 * The corps' settings as the admin reads and changes them (SCRUM-74), with when a member covering often is warned
 * about (SCRUM-83).
 */
record CorpsSettingsResponse(boolean approvalRequired, Rank approvingRank, BigDecimal overloadMultiple,
		int overloadMinimum, int certificationWarningDays, UUID updatedBy, Instant updatedAt) {
}

/**
 * approvalRequired is required; approvingRank is optional (null: any supervisor may approve). overloadMultiple (1.0 to
 * 10.0, one decimal), overloadMinimum (1 to 31) and certificationWarningDays (1 to 365, SCRUM-81) are optional: left
 * out, they stay as they are.
 */
record CorpsSettingsChange(Boolean approvalRequired, Rank approvingRank, BigDecimal overloadMultiple,
		Integer overloadMinimum, Integer certificationWarningDays) {
}
