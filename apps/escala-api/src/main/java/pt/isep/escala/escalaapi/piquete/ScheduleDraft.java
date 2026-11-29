package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * The week a supervisor is building, kept on the server until it is published or discarded
 */
@Entity
@Table(name = "schedule_draft")
class ScheduleDraft {

	@Id
	private UUID id;

	@Column(nullable = false, length = 8)
	private String week;

	@Column(nullable = false)
	private UUID supervisorId;

	@Column(nullable = false, columnDefinition = "TEXT")
	private String plan;

	@Column(nullable = false)
	private Instant updatedAt;

	protected ScheduleDraft() {
	}

	ScheduleDraft(UUID id, String week, UUID supervisorId, String plan, Instant updatedAt) {
		this.id = id;
		this.week = week;
		this.supervisorId = supervisorId;
		this.plan = plan;
		this.updatedAt = updatedAt;
	}

	String getWeek() {
		return week;
	}

	String getPlan() {
		return plan;
	}

	Instant getUpdatedAt() {
		return updatedAt;
	}

	void replace(String plan, Instant at) {
		this.plan = plan;
		this.updatedAt = at;
	}
}
