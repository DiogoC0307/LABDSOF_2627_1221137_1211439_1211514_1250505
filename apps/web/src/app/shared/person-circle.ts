import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** The initials of a person's first and last names: "Ana Maria Rocha" is AR. */
export function initials(fullName: string): string {
  const names = fullName.trim().split(/\s+/).filter(Boolean);
  const ends = names.length > 1 ? [names[0], names[names.length - 1]] : names;
  return ends.map((name) => Array.from(name)[0].toLocaleUpperCase('pt-PT')).join('');
}

/** A person as a circle with their initials, always beside their name or in a control that says it. */
@Component({
  selector: 'app-person-circle',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    // Shown by ::before: the letters are a drawing, not text that the control's name would have to repeat (WCAG 2.5.3)
    '[attr.data-initials]': 'letters()',
    class:
      'before:content-[attr(data-initials)] flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-container text-[0.9375rem] font-bold text-on-primary-container',
  },
})
export class PersonCircle {
  readonly name = input.required<string>();
  protected readonly letters = computed(() => initials(this.name()));
}
