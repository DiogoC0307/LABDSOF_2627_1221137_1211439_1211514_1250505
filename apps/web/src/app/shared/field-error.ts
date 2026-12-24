import { ChangeDetectionStrategy, Component, Injector, afterNextRender, input } from '@angular/core';

/**
 * What is wrong with one field, under it (SCRUM-185). The field points here with aria-describedby="error-<field>" and
 * has aria-invalid, so a screen reader says the problem with the field; it is outside the label, which stays the name.
 */
@Component({
  selector: 'app-field-error',
  template: '{{ text() }}',
  styles: `
    :host {
      display: block;
      font-size: 0.9375rem;
      font-weight: 600;
      color: var(--mat-sys-error);
    }

    :host([hidden]) {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[id]': "'error-' + field()",
    '[hidden]': '!text()',
    '[attr.data-field]': 'text() ? field() : null',
  },
})
export class FieldError {
  readonly field = input.required<string>();
  readonly text = input<string | null>(null);
}

/** Once the errors are on the page, puts the keyboard, and a phone's screen, on the first field that has one. */
export function focusFirstInvalid(page: HTMLElement, injector: Injector): void {
  afterNextRender(() => page.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]')?.focus(), { injector });
}
