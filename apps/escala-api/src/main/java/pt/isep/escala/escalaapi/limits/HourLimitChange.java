package pt.isep.escala.escalaapi.limits;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One limit that changed: what it was, what it became, who changed it and when. Never updated nor deleted. */
@Entity
@Table(name = "hour_limit_change")
class HourLimitChange {

	@Id
	private UUID id;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 30)
	private LimitName limitName;

	@Column(nullable = false)
	private int oldValue;

	@Column(nullable = false)
	private int newValue;

	@Column(nullable = false)
	private UUID changedBy;

	@Column(nullable = false)
	private Instant changedAt;

	protected HourLimitChange() {
	}

	HourLimitChange(LimitName limitName, int oldValue, int newValue, UUID changedBy, Instant changedAt) {
		this.id = UUID.randomUUID();
		this.limitName = limitName;
		this.oldValue = oldValue;
		this.newValue = newValue;
		this.changedBy = changedBy;
		this.changedAt = changedAt;
	}

	LimitName getLimitName() {
		return limitName;
	}

	int getOldValue() {
		return oldValue;
	}

	int getNewValue() {
		return newValue;
	}

	UUID getChangedBy() {
		return changedBy;
	}

	Instant getChangedAt() {
		return changedAt;
	}
}
