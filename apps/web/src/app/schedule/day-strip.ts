import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** A day under the week: whether its shifts have their people. */
export interface StripDay {
  date: string;
  weekday: string; // "Thu"
  day: string; // "24"
  month: string; // "December", for a screen reader
  state: 'none' | 'full' | 'short';
  today: boolean;
  past: boolean;
}

/**
 * The seven days under the week, for the supervisor on a phone (SCRUM-184): each full, needing people or without
 * shifts, told by the shape of its mark as well as its colour. Choosing a day goes to its shifts.
 */
@Component({
  selector: 'app-day-strip',
  template: `
    @for (day of days(); track day.date) {
      <button
        type="button"
        class="strip-day"
        [class.strip-day--today]="day.today"
        [class.strip-day--past]="day.past"
        [attr.aria-current]="day.today ? 'date' : null"
        (click)="chosen.emit(day.date)"
      >
        <span class="weekday">{{ day.weekday }}</span
        >&ngsp;<span class="number">{{ day.day }}</span
        ><span class="sr-only">&ngsp;{{ day.month }}{{ known() ? ', ' + words[day.state] : '' }}</span>
        <span class="mark" [class.mark--full]="day.state === 'full'" [class.mark--short]="day.state === 'short'"></span>
      </button>
    }
  `,
  styleUrl: './day-strip.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', 'aria-label': 'Go to a day' },
})
export class DayStrip {
  readonly days = input.required<StripDay[]>();
  readonly known = input(true); // False until the week is here: nobody knows then which days have shifts (SCRUM-182)
  readonly chosen = output<string>();

  protected readonly words = { none: 'no shifts', full: 'full', short: 'needs people' } as const;
}
