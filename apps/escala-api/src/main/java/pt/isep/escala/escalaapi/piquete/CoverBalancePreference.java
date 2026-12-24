package pt.isep.escala.escalaapi.piquete;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Whether a member hid their cover balance card (SCRUM-82 AC3). Kept on the server, so it holds on every device. */
@Entity
@Table(name = "cover_balance_preference")
class CoverBalancePreference {

	@Id
	private UUID memberId;

	@Column(nullable = false)
	private boolean hidden;

	@Column(nullable = false)
	private Instant updatedAt;

	protected CoverBalancePreference() {
	}

	CoverBalancePreference(UUID memberId, boolean hidden, Instant at) {
		this.memberId = memberId;
		this.hidden = hidden;
		this.updatedAt = at;
	}

	boolean isHidden() {
		return hidden;
	}

	void change(boolean newHidden, Instant at) {
		this.hidden = newHidden;
		this.updatedAt = at;
	}
}
