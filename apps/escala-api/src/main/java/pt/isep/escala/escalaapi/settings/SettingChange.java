package pt.isep.escala.escalaapi.settings;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One setting that changed: what it was, what it became, who changed it and when. Never updated nor deleted. */
@Entity
@Table(name = "corps_setting_change")
class SettingChange {

	/** The settings by the names the history gives them. */
	enum Setting {
		APPROVAL_REQUIRED,
		/** Who may approve besides the supervisors: ADMIN and ranks, with commas. */
		APPROVING_ROLES,
		OVERLOAD_MULTIPLE,
		OVERLOAD_MINIMUM,
		CERTIFICATION_WARNING_DAYS,
		COVER_ALERT_WAIT_MINUTES
	}

	@Id
	private UUID id;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 30)
	private Setting setting;

	@Column(nullable = false)
	private String oldValue;

	@Column(nullable = false)
	private String newValue;

	@Column(nullable = false)
	private UUID changedBy;

	@Column(nullable = false)
	private Instant changedAt;

	protected SettingChange() {
	}

	SettingChange(Setting setting, String oldValue, String newValue, UUID changedBy, Instant changedAt) {
		this.id = UUID.randomUUID();
		this.setting = setting;
		this.oldValue = oldValue;
		this.newValue = newValue;
		this.changedBy = changedBy;
		this.changedAt = changedAt;
	}

	Setting getSetting() {
		return setting;
	}

	String getOldValue() {
		return oldValue;
	}

	String getNewValue() {
		return newValue;
	}

	UUID getChangedBy() {
		return changedBy;
	}

	Instant getChangedAt() {
		return changedAt;
	}
}
