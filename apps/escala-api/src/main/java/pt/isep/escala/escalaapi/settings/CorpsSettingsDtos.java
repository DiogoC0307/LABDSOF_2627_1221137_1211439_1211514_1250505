package pt.isep.escala.escalaapi.settings;

import java.time.Instant;
import java.util.UUID;
import pt.isep.escala.escalaapi.member.Rank;

/** The corps' settings as the admin reads and changes them (SCRUM-74). */
record CorpsSettingsResponse(boolean approvalRequired, Rank approvingRank, UUID updatedBy, Instant updatedAt) {
}

/** approvalRequired is required; approvingRank is optional (null: any supervisor may approve). */
record CorpsSettingsChange(Boolean approvalRequired, Rank approvingRank) {
}
