import { DestroyRef, Signal, inject, signal } from '@angular/core';

/** The present time, once a minute: an app left open on a phone does not go on offering what is over (SCRUM-184). */
export function nowEveryMinute(): Signal<Date> {
  const now = signal(new Date());
  const timer = setInterval(() => now.set(new Date()), 60_000);
  inject(DestroyRef).onDestroy(() => clearInterval(timer));
  return now.asReadonly();
}
