import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { COMMON } from '../shared/texts';
import { MINUTES_IN_DAY, timeLabel } from './schedule-rules';
import { SHIFT_FORM } from './shift-texts';
import { TimeField } from './time-field';

// "00:00" to "23:00": the list of a Start box
const WHOLE_HOURS: readonly string[] = Array.from({ length: 24 }, (_, hour) => timeLabel(hour * 60));

// An end time in format "HH:MM", with "(next day)" after midnight
export function endLabel(value: number): string {
  return value > MINUTES_IN_DAY ? `${timeLabel(value)}${COMMON().nextDay}` : timeLabel(value);
}

// The list of an End box: from the hour after the start to 24 hours after it
function endHours(start: number): string[] {
  const hours: string[] = [];

  for (let value = Math.floor(start / 60) * 60 + 60; value <= start + MINUTES_IN_DAY; value += 60) {
    hours.push(endLabel(value));
  }

  return hours;
}

/**
 * The Start and End boxes of a shift, in the side panel and in the Add shift dialog.
 *
 * Only a supervisor who changes a shift needs them, and they bring most of Angular Material, so they are downloaded
 * when they are first shown (SCRUM-190). TimeField must be imported nowhere else, or it goes back to the first download.
 */
@Component({
  selector: 'app-shift-times',
  imports: [TimeField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid grid-cols-2 items-start gap-3' },
  template: `
    @defer (on immediate) {
      <app-time-field
        [label]="t().start"
        example="08:30"
        [value]="startShown()"
        [options]="startOptions"
        [accept]="takeStart()"
      />
      <app-time-field [label]="t().end" example="20:30" [value]="endShown()" [options]="endOptions()" [accept]="takeEnd()" />
    } @placeholder {
      <!-- As tall as the boxes, so nothing moves when they come -->
      <output class="col-span-2 m-0! flex! h-[52px] items-center text-ink-muted">{{ common().loading }}</output>
    } @error {
      <p class="error col-span-2 m-0" role="alert">
        {{ t().timesNotLoaded }}
      </p>
    }
  `,
})
export class ShiftTimes {
  protected readonly t = SHIFT_FORM;
  protected readonly common = COMMON;
  // In minutes from the start of the shift's day
  readonly start = input.required<number>();
  readonly end = input.required<number>();
  // Take what was written: the time as the box should show it, or null when it is not one
  readonly takeStart = input.required<(text: string) => string | null>();
  readonly takeEnd = input.required<(text: string) => string | null>();

  protected readonly startShown = computed(() => timeLabel(this.start()));
  protected readonly endShown = computed(() => endLabel(this.end()));
  protected readonly startOptions = WHOLE_HOURS;
  protected readonly endOptions = computed(() => endHours(this.start()));
}
