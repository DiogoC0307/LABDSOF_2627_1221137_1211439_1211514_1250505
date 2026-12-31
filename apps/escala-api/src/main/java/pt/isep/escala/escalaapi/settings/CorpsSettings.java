package pt.isep.escala.escalaapi.settings;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import pt.isep.escala.escalaapi.member.Rank;

/**
 * The corps' settings the admin changes in the app (SCRUM-74). One row, as there is one corps per installation.
 * Approval of swaps and covers is off by default: the supervisor is only informed (D-01 option C, RN11).
 */
@Entity
@Table(name = "corps_settings")
class CorpsSettings {

	static final short ONLY_ROW = 1;

	@Id
	private short id;

	@Column(nullable = false)
	private boolean approvalRequired;

	// RN11: who else may approve, besides the supervisors (SCRUM-203)
	@Column(nullable = false)
	private boolean adminsApprove;

	@ElementCollection
	@CollectionTable(name = "corps_settings_approving_rank", joinColumns = @JoinColumn(name = "corps_settings_id"))
	@Enumerated(EnumType.STRING)
	@Column(name = "rank", nullable = false, length = 30)
	private Set<Rank> approvingRanks = EnumSet.noneOf(Rank.class);

	// SCRUM-83: a member is warned about when their covers in a month are more than this times the corps' average
	@Column(nullable = false, precision = 3, scale = 1)
	private BigDecimal overloadMultiple;

	// SCRUM-83: and at least this many
	@Column(nullable = false)
	private short overloadMinimum;

	// SCRUM-81: the admin is warned about certifications that expire within this many days
	@Column(nullable = false)
	private short certificationWarningDays;

	// SCRUM-86: how long nobody has to be left to ask before the supervisor is alerted
	@Column(nullable = false)
	private short coverAlertWaitMinutes;

	private UUID updatedBy;

	private Instant updatedAt;

	protected CorpsSettings() {
	}

	/** Each setting as the history writes it. */
	Map<SettingChange.Setting, String> values() {
		Map<SettingChange.Setting, String> values = new EnumMap<>(SettingChange.Setting.class);
		values.put(SettingChange.Setting.APPROVAL_REQUIRED, String.valueOf(approvalRequired));
		values.put(SettingChange.Setting.APPROVING_ROLES,
				Stream.concat(adminsApprove ? Stream.of("ADMIN") : Stream.empty(), approvingRanks.stream().sorted().map(Rank::name))
						.collect(Collectors.joining(",")));
		values.put(SettingChange.Setting.OVERLOAD_MULTIPLE, overloadMultiple.toPlainString());
		values.put(SettingChange.Setting.OVERLOAD_MINIMUM, String.valueOf(overloadMinimum));
		values.put(SettingChange.Setting.CERTIFICATION_WARNING_DAYS, String.valueOf(certificationWarningDays));
		values.put(SettingChange.Setting.COVER_ALERT_WAIT_MINUTES, String.valueOf(coverAlertWaitMinutes));
		return values;
	}

	boolean isApprovalRequired() {
		return approvalRequired;
	}

	boolean isAdminsApprove() {
		return adminsApprove;
	}

	Set<Rank> getApprovingRanks() {
		return approvingRanks;
	}

	void changeAdminsApprove(boolean approve) {
		this.adminsApprove = approve;
	}

	void changeApprovingRanks(Set<Rank> ranks) {
		approvingRanks.retainAll(ranks);
		approvingRanks.addAll(ranks);
	}

	BigDecimal getOverloadMultiple() {
		return overloadMultiple;
	}

	int getOverloadMinimum() {
		return overloadMinimum;
	}

	void changeOverload(BigDecimal multiple, int minimum) {
		this.overloadMultiple = multiple;
		this.overloadMinimum = (short) minimum;
	}

	int getCertificationWarningDays() {
		return certificationWarningDays;
	}

	void changeCertificationWarningDays(int days) {
		this.certificationWarningDays = (short) days;
	}

	int getCoverAlertWaitMinutes() {
		return coverAlertWaitMinutes;
	}

	void changeCoverAlertWaitMinutes(int minutes) {
		this.coverAlertWaitMinutes = (short) minutes;
	}

	UUID getUpdatedBy() {
		return updatedBy;
	}

	Instant getUpdatedAt() {
		return updatedAt;
	}

	void change(boolean newApprovalRequired, UUID by, Instant at) {
		this.approvalRequired = newApprovalRequired;
		this.updatedBy = by;
		this.updatedAt = at;
	}
}
