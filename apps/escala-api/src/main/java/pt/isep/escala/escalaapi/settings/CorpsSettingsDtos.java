package pt.isep.escala.escalaapi.settings;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import pt.isep.escala.escalaapi.member.Rank;

/**
 * The corps' settings as the admin reads and changes them (SCRUM-74), with when a member covering often is warned
 * about (SCRUM-83).
 */
record CorpsSettingsResponse(boolean approvalRequired, boolean adminsApprove, List<Rank> approvingRanks,
		BigDecimal overloadMultiple, int overloadMinimum, int certificationWarningDays, int coverAlertWaitMinutes,
		UUID updatedBy, Instant updatedAt) {
}

/**
 * approvalRequired is required. adminsApprove and approvingRanks (who else may approve, besides the supervisors),
 * overloadMultiple (1.0 to 10.0, one decimal), overloadMinimum (1 to 31), certificationWarningDays (1 to 365,
 * SCRUM-81) and coverAlertWaitMinutes (0 to 120, whole, SCRUM-86) are optional: left out, they stay as they are.
 */
record CorpsSettingsChange(Boolean approvalRequired, Boolean adminsApprove, Set<Rank> approvingRanks,
		BigDecimal overloadMultiple, Integer overloadMinimum, Integer certificationWarningDays,
		BigDecimal coverAlertWaitMinutes) {
}

/** One change of one setting; APPROVING_ROLES has ADMIN and ranks, with commas. */
record SettingChangeResponse(SettingChange.Setting setting, String oldValue, String newValue, String changedBy,
		Instant changedAt) {
}
