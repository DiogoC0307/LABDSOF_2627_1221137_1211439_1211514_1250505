import { computed, effect, inject, untracked } from '@angular/core';
import { NotificationService } from '../notifications/notification.service';

/** Loads a list now, and again when a notification about extra hours arrives, so the page follows the bell (SCRUM-84). */
export function reloadOnNotice(load: () => void): void {
  const notifications = inject(NotificationService);
  const newest = computed(() => notifications.list().find((each) => each.extraHoursId)?.id);
  effect(() => {
    newest();
    untracked(load);
  });
}
