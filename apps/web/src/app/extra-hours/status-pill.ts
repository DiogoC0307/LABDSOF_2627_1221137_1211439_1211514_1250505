import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { STATUS_LABELS } from './extra-hours-text';
import { ExtraHoursStatus } from './extra-hours.service';

const COLOURS: Readonly<Record<ExtraHoursStatus, string>> = {
  IN_PROGRESS: 'bg-tint text-on-primary-container',
  WAITING: 'bg-(--app-warn-tint) text-warn',
  CONTESTED: 'bg-(--app-warn-tint) text-warn',
  APPROVED: 'bg-(--app-ok-tint) text-(--app-ok)',
  REJECTED: 'bg-(--app-error-tint) text-error',
  REJECTED_AGAIN: 'bg-(--app-error-tint) text-error',
};

/** Where a request of extra hours is, in words and in colour (SCRUM-84). */
@Component({
  selector: 'app-status-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="inline-block rounded-full px-2.5 py-0.5 text-[0.8125rem] font-bold {{ colours() }}">{{ label() }}</span>`,
})
export class StatusPill {
  readonly status = input.required<ExtraHoursStatus>();
  protected readonly label = computed(() => STATUS_LABELS[this.status()]);
  protected readonly colours = computed(() => COLOURS[this.status()]);
}
