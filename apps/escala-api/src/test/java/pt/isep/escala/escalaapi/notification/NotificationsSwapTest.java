package pt.isep.escala.escalaapi.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** Both shifts of a swap are stored on the notification (SCRUM-68). Applying one stores SWAP_APPLIED (SCRUM-69). */
@ExtendWith(MockitoExtension.class)
class NotificationsSwapTest {

	@Mock
	NotificationRepository repository;

	@Test
	void askedAndDeclinedCarryBothShifts() {
		Clock clock = Clock.fixed(Instant.parse("2026-12-01T10:00:00Z"), ZoneOffset.UTC);
		Notifications notifications = new Notifications(repository, clock);
		UUID swap = UUID.randomUUID();
		UUID shift = UUID.randomUUID();
		Instant saturday = Instant.parse("2026-12-05T20:00:00Z");
		Instant sunday = Instant.parse("2026-12-06T08:00:00Z");
		Instant tuesday = Instant.parse("2026-12-01T08:00:00Z");
		Instant tuesdayEnd = Instant.parse("2026-12-01T20:00:00Z");

		notifications.swapRequested(UUID.randomUUID(), "2026-W49", shift, saturday, sunday, tuesday, tuesdayEnd, swap,
				"DRIVER", "CREW_MEMBER");
		notifications.swapDeclined(UUID.randomUUID(), "2026-W49", shift, saturday, sunday, tuesday, tuesdayEnd, swap,
				"DRIVER", "CREW_MEMBER");

		ArgumentCaptor<Notification> saved = ArgumentCaptor.forClass(Notification.class);
		verify(repository, org.mockito.Mockito.times(2)).save(saved.capture());
		assertThat(saved.getAllValues()).extracting(Notification::getType)
				.containsExactly(NotificationType.SWAP_REQUESTED, NotificationType.SWAP_DECLINED);
		Notification asked = saved.getAllValues().getFirst();
		assertThat(asked.getStartsAt()).isEqualTo(saturday);
		assertThat(asked.getEndsAt()).isEqualTo(sunday);
		assertThat(asked.getPreviousStartsAt()).isEqualTo(tuesday);
		assertThat(asked.getPreviousEndsAt()).isEqualTo(tuesdayEnd);
		assertThat(asked.getSwapRequestId()).isEqualTo(swap);
		assertThat(asked.getRole()).isEqualTo("DRIVER");
		assertThat(asked.getCounterpartRole()).isEqualTo("CREW_MEMBER");
		assertThat(asked.getWeek()).isEqualTo("2026-W49");
		assertThat(asked.getPiqueteId()).isEqualTo(shift);
	}

	@Test
	void appliedCarriesBothShifts() {
		Clock clock = Clock.fixed(Instant.parse("2026-12-01T10:00:00Z"), ZoneOffset.UTC);
		Notifications notifications = new Notifications(repository, clock);
		UUID swap = UUID.randomUUID();
		UUID shift = UUID.randomUUID();
		Instant saturday = Instant.parse("2026-12-05T20:00:00Z");
		Instant sunday = Instant.parse("2026-12-06T08:00:00Z");
		Instant tuesday = Instant.parse("2026-12-01T08:00:00Z");
		Instant tuesdayEnd = Instant.parse("2026-12-01T20:00:00Z");

		notifications.swapApplied(UUID.randomUUID(), "2026-W49", shift, saturday, sunday, tuesday, tuesdayEnd, swap,
				"DRIVER", "DRIVER");

		ArgumentCaptor<Notification> saved = ArgumentCaptor.forClass(Notification.class);
		verify(repository).save(saved.capture());
		assertThat(saved.getValue().getType()).isEqualTo(NotificationType.SWAP_APPLIED);
		assertThat(saved.getValue().getStartsAt()).isEqualTo(saturday);
		assertThat(saved.getValue().getPreviousStartsAt()).isEqualTo(tuesday);
		assertThat(saved.getValue().getSwapRequestId()).isEqualTo(swap);
	}
}
