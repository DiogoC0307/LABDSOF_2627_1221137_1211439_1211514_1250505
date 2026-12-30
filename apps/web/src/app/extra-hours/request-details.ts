import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { period, served } from './extra-hours-text';
import { ExtraHours } from './extra-hours.service';
import { StatusPill } from './status-pill';
import { EXTRA_HOURS, KIND_LABELS } from './texts';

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
      <p class="m-0 text-ink-muted">{{ t().afterShift(period(shiftStart, request().startsAt)) }}</p>
    }
    <p class="served m-0">{{ served() }}</p>
    <p class="m-0 wrap-anywhere">{{ t().reasonIs(request().reason) }}</p>
    @if (request().rejectionReason; as why) {
      <p class="m-0 wrap-anywhere">{{ t().rejectedBecause(why) }}</p>
    }
    @if (request().contestComment; as comment) {
      <p class="m-0 wrap-anywhere">{{ t().contestedBecause(comment) }}</p>
    }
    @if (request().finalRejectionReason; as why) {
      <p class="m-0 wrap-anywhere">{{ t().rejectedAgainBecause(why) }}</p>
    }
  `,
  host: { class: 'flex flex-col gap-1' },
})
export class ExtraHoursDetails {
  protected readonly t = EXTRA_HOURS;
  readonly request = input.required<ExtraHours>();
  protected readonly kind = computed(() => KIND_LABELS()[this.request().kind]);
  protected readonly served = computed(() => served(this.request()));
  protected readonly period = period;
}
