import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** A required text of 500 characters at most: a reason or a comment (SCRUM-84). */
@Component({
  selector: 'app-reason-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="text-base! font-semibold" [attr.for]="fieldName()">{{ label() }}</label>
    <textarea
      class="mt-1 w-full"
      rows="3"
      maxlength="500"
      required
      [id]="fieldName()"
      [name]="fieldName()"
      [value]="text()"
      [attr.aria-invalid]="error() ? true : null"
      [attr.aria-describedby]="error() ? fieldName() + '-error' : null"
      (input)="text.set($any($event.target).value)"
    ></textarea>
    @if (error(); as message) {
      <p class="error mt-1! mb-0!" role="alert" [id]="fieldName() + '-error'">{{ message }}</p>
    }
  `,
  host: { class: 'block' },
})
export class ReasonField {
  readonly label = input.required<string>();
  /** Also its id, so it is unique on the page. */
  readonly fieldName = input.required<string>();
  readonly error = input<string>();
  readonly text = model('');
}
