import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** The initials of a person's first and last names: "Ana Maria Rocha" is AR. */
export function initials(fullName: string): string {
  const names = fullName.trim().split(/\s+/).filter(Boolean);
  const ends = names.length > 1 ? [names[0], names[names.length - 1]] : names;
  return ends.map((name) => Array.from(name)[0].toLocaleUpperCase('pt-PT')).join('');
}

/**
 * A person as a circle with their initials, always beside their name or in a control that says it. With no name (null)
 * it is an open place, a dashed circle with "+" (SCRUM-184).
 */
@Component({
  selector: 'app-person-circle',
  template: '',
  styleUrl: './person-circle.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[attr.data-initials]': 'letters()',
    '[class.open]': 'name() === null',
    '[class.you]': 'you()',
    '[class.past]': 'past()',
    '[class.small]': 'small()',
  },
})
export class PersonCircle {
  readonly name = input.required<string | null>();
  readonly you = input(false); // The person signed in
  readonly past = input(false); // On a shift that has already happened
  readonly small = input(false); // On a shift card

  protected readonly letters = computed(() => {
    const name = this.name();
    return name === null ? '+' : initials(name);
  });
}
