import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { KIND_LABELS, period, served } from './extra-hours-text';
import { ExtraHours } from './extra-hours.service';
import { StatusPill } from './status-pill';

/** What a request says, for its member and for the supervisor: when, why, and what each one wrote (SCRUM-84). */
@Component({
  selector: 'app-extra-hours-details',
  imports: [StatusPill],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
      <strong class="text-[1.0625rem]">{{ kind() }}</strong>
      <app-status-pill [status]="request().status" />
    </p>
    @if (request().shiftStartsAt; as shiftStart) {
      <p class="m-0 text-ink-muted">After the shift {{ period(shiftStart, request().startsAt) }}</p>
    }
    <p class="served m-0">{{ served() }}</p>
    <p class="m-0 wrap-anywhere">Reason: {{ request().reason }}</p>
    @if (request().rejectionReason; as why) {
      <p class="m-0 wrap-anywhere">Rejected: {{ why }}</p>
    }
    @if (request().contestComment; as comment) {
      <p class="m-0 wrap-anywhere">Contested: {{ comment }}</p>
    }
    @if (request().finalRejectionReason; as why) {
      <p class="m-0 wrap-anywhere">Rejected again: {{ why }}</p>
    }
  `,
  host: { class: 'flex flex-col gap-1' },
})
export class ExtraHoursDetails {
  readonly request = input.required<ExtraHours>();
  protected readonly kind = computed(() => KIND_LABELS[this.request().kind]);
  protected readonly served = computed(() => served(this.request()));
  protected readonly period = period;
}
