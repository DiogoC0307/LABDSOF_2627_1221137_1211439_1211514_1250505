import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { todayInLisbon } from '../schedule/iso-week';
import { FieldError, focusFirstInvalid } from '../shared/field-error';
import { keepFocus, pressedByKeyboard } from '../shared/focus';
import { LoadError, whyNot } from '../shared/load-error';
import { lisbonToUtc, nextDay } from './lisbon-time';
import { UnavailabilityMessage } from './message';
import { savedPeriodWords } from './period-words';

interface Period {
  id: string;
  startsAt: string;
  endsAt: string;
  source: string;
}

interface InvalidField {
  field: string;
  code: string;
}

const MESSAGES: Record<string, string> = {
  ends_before_start: 'The end is before the start.',
  in_the_past: 'This period has already ended.',
  too_far_ahead: 'The start is more than 6 months ahead.',
};
const REQUIRED: Record<string, string> = { startsAt: 'Choose the first day.', endsAt: 'Choose the last day.' };

/**
 * "When I can't": the member's own periods and the form (SCRUM-64). Dates and times only, never a reason (09).
 * A day without a time runs from 00:00 to 00:00 of the next day, in Lisbon; the API stores UTC.
 *
 * With AI on, the member's own words come first and "Pick the dates myself" opens the form; with AI off, or when
 * escala-api can't say (offline), there is only the form (SCRUM-89 AC2, SCRUM-185 AC1).
 */
@Component({
  selector: 'app-unavailability',
  imports: [FormsModule, FieldError, LoadError, UnavailabilityMessage],
  templateUrl: './unavailability.html',
  styleUrl: './unavailability.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class Unavailability implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly keepFocus = keepFocus();
  private readonly byKeyboard = pressedByKeyboard();

  /** Whether AI is on; null until escala-api answers, and neither way of choosing dates is shown before that. */
  protected readonly ai = signal<boolean | null>(null);
  protected readonly formOpen = signal(false);

  private readonly periods = signal<Period[]>([]);
  protected readonly saved = computed(() => {
    const today = todayInLisbon();
    return this.periods().map(({ id, startsAt, endsAt }) => ({ id, ...savedPeriodWords(startsAt, endsAt, today) }));
  });
  protected readonly loaded = signal(false);
  protected readonly errors = signal<InvalidField[]>([]);
  /** A problem that is of no field: not saved. */
  protected readonly formError = computed(() =>
    this.errors().some(({ field }) => !(field in REQUIRED)) ? 'The dates were not saved. Try again.' : null,
  );
  protected readonly loadError = signal<string | null>(null);
  protected readonly removeError = signal<string | null>(null);
  /** The periods being removed: until the API answers, a second click sends nothing (SCRUM-221). */
  protected readonly removing = signal<ReadonlySet<string>>(new Set());
  /** True while the period is being saved: the button is off but keeps the focus, and a second click sends nothing (SCRUM-158). */
  protected readonly saving = signal(false);

  protected startDate = '';
  protected startTime = '';
  protected endDate = '';
  protected endTime = '';

  ngOnInit(): void {
    this.reload();
    this.http.get<{ aiEnabled: boolean }>('/api/v1/unavailability-messages/settings').subscribe({
      next: (settings) => this.ai.set(settings.aiEnabled === true),
      error: () => this.ai.set(false),
    });
  }

  protected toggleForm(): void {
    this.formOpen.update((open) => !open);
    if (this.formOpen()) {
      this.focus('[name="startDate"]');
    }
  }

  /** AI is off now, and the message went with the button that was pressed: on to the form that takes its place. */
  protected turnedOff(): void {
    this.ai.set(false);
    this.keepFocus('[name="startDate"]');
  }

  /** What is wrong with a field, in words. */
  protected text(field: string): string | null {
    const error = this.errors().find((each) => each.field === field);
    if (!error) {
      return null;
    }
    return error.code === 'required' ? REQUIRED[field] : (MESSAGES[error.code] ?? 'Check this date.');
  }

  protected save(): void {
    if (this.saving()) {
      return;
    }
    if (this.startDate === '' || this.endDate === '') {
      this.showErrors([
        ...(this.startDate === '' ? [{ field: 'startsAt', code: 'required' }] : []),
        ...(this.endDate === '' ? [{ field: 'endsAt', code: 'required' }] : []),
      ]);
      return;
    }
    const startsAt = lisbonToUtc(this.startDate, this.startTime);
    const endsAt = this.endTime === '' ? lisbonToUtc(nextDay(this.endDate), '') : lisbonToUtc(this.endDate, this.endTime);
    if (endsAt <= startsAt) {
      this.showErrors([{ field: 'endsAt', code: 'ends_before_start' }]);
      return;
    }
    this.errors.set([]);
    this.saving.set(true);
    this.http
      .post<Period>('/api/v1/unavailabilities', { startsAt, endsAt })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.startDate = '';
          this.startTime = '';
          this.endDate = '';
          this.endTime = '';
          if (this.byKeyboard()) {
            this.focus('.saved-title'); // Where the new dates are, as after "Yes, save it"
          }
          this.reload();
        },
        error: (error: unknown) => this.showErrors(this.apiErrors(error)),
      });
  }

  protected remove(id: string): void {
    if (this.removing().has(id)) {
      return;
    }
    this.removeError.set(null);
    this.removing.update((all) => new Set([...all, id]));
    this.http
      .delete(`/api/v1/unavailabilities/${id}`)
      .pipe(finalize(() => this.removing.update((all) => new Set([...all].filter((each) => each !== id)))))
      .subscribe({
        next: () => {
          this.periods.update((all) => all.filter((each) => each.id !== id)); // The list can take seconds to come again
          this.changed();
        },
        error: (error: unknown) => this.removeError.set(`Could not remove the dates. ${whyNot(error)}`),
      });
  }

  /** The button that was pressed is gone with the period, or the proposal: the list is where to go on from. */
  protected changed(): void {
    this.focus('.saved-title');
    this.reload();
  }

  protected reload(): void {
    this.loadError.set(null);
    this.http.get<Period[]>('/api/v1/unavailabilities').subscribe({
      next: (list) => {
        this.periods.set(list);
        this.loaded.set(true);
      },
      error: (error: unknown) => this.loadError.set(`Could not load your dates. ${whyNot(error)}`),
    });
  }

  private showErrors(errors: InvalidField[]): void {
    this.errors.set(errors);
    focusFirstInvalid(this.page, this.injector);
  }

  private focus(selector: string): void {
    afterNextRender(() => this.page.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  private apiErrors(error: unknown): InvalidField[] {
    const body = error instanceof HttpErrorResponse ? (error.error as { errors?: InvalidField[] } | null) : null;
    return body?.errors && body.errors.length > 0 ? body.errors : [{ field: 'period', code: 'not_saved' }];
  }
}
