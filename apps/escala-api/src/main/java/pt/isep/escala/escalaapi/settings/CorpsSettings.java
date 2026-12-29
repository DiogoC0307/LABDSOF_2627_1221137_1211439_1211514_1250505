package pt.isep.escala.escalaapi.settings;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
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

	// RN11: the lowest rank of a supervisor who may approve; null means any supervisor
	@Enumerated(EnumType.STRING)
	@Column(length = 30)
	private Rank approvingRank;

	// SCRUM-83: a member is warned about when their covers in a month are more than this times the corps' average
	@Column(nullable = false, precision = 3, scale = 1)
	private BigDecimal overloadMultiple;

	// SCRUM-83: and at least this many
	@Column(nullable = false)
	private short overloadMinimum;

	// SCRUM-81: the admin is warned about certifications that expire within this many days
	@Column(nullable = false)
	private short certificationWarningDays;

	private UUID updatedBy;

	private Instant updatedAt;

	protected CorpsSettings() {
	}

	boolean isApprovalRequired() {
		return approvalRequired;
	}

	Rank getApprovingRank() {
		return approvingRank;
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

	UUID getUpdatedBy() {
		return updatedBy;
	}

	Instant getUpdatedAt() {
		return updatedAt;
	}

	void change(boolean newApprovalRequired, Rank newApprovingRank, UUID by, Instant at) {
		this.approvalRequired = newApprovalRequired;
		this.approvingRank = newApprovingRank;
		this.updatedBy = by;
		this.updatedAt = at;
	}
}
