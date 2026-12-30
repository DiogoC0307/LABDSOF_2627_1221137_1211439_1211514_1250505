import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * One number of hours of the Settings page, with its label and what is wrong with it. In a grid it takes three rows:
 * beside another field, a label of two lines does not push its number down.
 */
@Component({
  selector: 'app-hour-field',
  template: `
    <label [for]="fieldId()" class="self-end">{{ label() }}</label>
    <span class="flex items-center gap-2" [class]="alone() ? 'w-[calc(50%-0.375rem)]' : ''">
      <input
        type="text"
        inputmode="numeric"
        autocomplete="off"
        class="w-full min-w-0 text-[18px] font-bold aria-invalid:border-error"
        [id]="fieldId()"
        [name]="fieldId()"
        [value]="value()"
        [attr.aria-invalid]="error() ? true : null"
        [attr.aria-describedby]="(error() ? fieldId() + '-error ' : '') + hintId()"
        (input)="edited.emit($any($event.target).value)"
      />
      <span class="text-[15px] text-ink-muted" aria-hidden="true">h</span>
    </span>
    @if (error(); as text) {
      <p class="m-0 text-[15px] font-semibold text-error" [id]="fieldId() + '-error'">{{ text }}</p>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'row-span-3 grid grid-rows-subgrid gap-y-1',
    '[class.col-span-2]': 'alone()',
  },
})
export class HourField {
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly error = input<string>();
  /** The ID of the text that says which hours are allowed. */
  readonly hintId = input.required<string>();
  /** With no field beside it: the label takes the whole width, and the box still half. */
  readonly alone = input(false);
  readonly edited = output<string>();
}
