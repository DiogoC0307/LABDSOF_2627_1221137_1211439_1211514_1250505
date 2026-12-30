import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { lisbonInstant } from '../schedule/shift-time';
import { EXTRA_HOURS } from './texts';

/**
 * A day and a time on the Lisbon clock, as two native fields with one name and one error (SCRUM-84). One
 * under the other where both do not fit side by side.
 */
@Component({
  selector: 'app-moment-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset class="m-0! border-0! p-0!" [attr.aria-describedby]="error() ? fieldName() + '-error' : null">
      <legend class="mb-1 p-0 text-base font-semibold text-ink">{{ legend() }}</legend>
      <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-3">
        <label class="min-w-0">
          {{ t().day }}
          <input
            type="date"
            required
            class="w-full"
            [name]="fieldName() + 'Day'"
            [value]="day()"
            [attr.aria-invalid]="error() ? true : null"
            (input)="day.set($any($event.target).value)"
          />
        </label>
        <label class="min-w-0">
          {{ t().time }}
          <input
            type="time"
            required
            class="w-full"
            [name]="fieldName() + 'Time'"
            [value]="time()"
            [attr.aria-invalid]="error() ? true : null"
            (input)="time.set($any($event.target).value)"
          />
        </label>
      </div>
      @if (error(); as text) {
        <p class="error mt-1! mb-0!" role="alert" [id]="fieldName() + '-error'">{{ text }}</p>
      }
    </fieldset>
  `,
  host: { class: 'block' },
})
export class MomentField {
  protected readonly t = EXTRA_HOURS;
  readonly legend = input.required<string>();
  readonly fieldName = input.required<string>();
  readonly error = input<string>();
  readonly day = model('');
  readonly time = model('');

  /** The instant in UTC; null until both fields are filled in. */
  readonly instant = computed(() => (this.day() && this.time() ? lisbonInstant(this.day(), this.time()) : null));
}
