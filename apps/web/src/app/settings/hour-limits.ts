import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { Observable, tap } from 'rxjs';
import { LoadError, whyNot } from '../shared/load-error';

type ServiceType = 'volunteer' | 'professional';

/** The hour limits as GET and PUT /api/v1/hour-limits carry them (SCRUM-177). */
export interface HourLimitsView {
  weeklyHours: Record<ServiceType, number>;
  extraHours: Record<ServiceType, number>;
  changedBy: string | null;
  changedAt: string | null;
}

/** One value that changed, as GET /api/v1/hour-limits/history lists it, the newest first. */
interface HourLimitChange {
  limit: string;
  oldValue: number;
  newValue: number;
  changedBy: string;
  changedAt: string;
}

/** The four fields, by the names the API gives them in its errors. */
type Field = `${'weeklyHours' | 'extraHours'}.${ServiceType}`;
type Values = Record<Field, string>;

const MIN_HOURS = 1;
const MAX_HOURS = 168;

const GROUPS: readonly {
  name: string;
  fields: readonly { field: Field; id: string; label: string }[];
}[] = [
  {
    name: 'Volunteers',
    fields: [
      { field: 'weeklyHours.volunteer', id: 'weekly-volunteer', label: 'Per week' },
      { field: 'extraHours.volunteer', id: 'extra-volunteer', label: 'Extra per week' },
    ],
  },
  {
    name: 'Professionals',
    fields: [
      { field: 'weeklyHours.professional', id: 'weekly-professional', label: 'Per week' },
      { field: 'extraHours.professional', id: 'extra-professional', label: 'Extra per week' },
    ],
  },
];
const FIELDS = GROUPS.flatMap((group) => group.fields.map(({ field }) => field));

const LIMIT_LABELS: Readonly<Record<string, string>> = {
  WEEKLY_VOLUNTEER: 'Volunteers, per week',
  EXTRA_VOLUNTEER: 'Volunteers, extra per week',
  WEEKLY_PROFESSIONAL: 'Professionals, per week',
  EXTRA_PROFESSIONAL: 'Professionals, extra per week',
};

const ERRORS: Readonly<Record<string, string>> = {
  required: 'Enter the hours.',
  invalid: 'Use a whole number.',
  too_small: `Use a number from ${MIN_HOURS} to ${MAX_HOURS}.`,
  too_large: `Use a number from ${MIN_HOURS} to ${MAX_HOURS}.`,
};

const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon',
  hour: '2-digit',
  minute: '2-digit',
});

/** "Changed by Synthetic Admin on 23 December 2026", or without the name when the API has none. */
export function changedText(at: string | null | undefined, by?: string | null): string {
  if (!at) {
    return 'Not changed yet.';
  }
  const who = by ? ` by ${by}` : '';
  return `Changed${who} on ${DAY.format(new Date(at))}`;
}

/**
 * The corps' hour limits (SCRUM-177): the hours a week and the extra hours, for volunteers and for professionals, who
 * changed them last and the history. The page around it has the one "Save changes" and calls save().
 */
@Component({
  selector: 'app-hour-limits',
  imports: [LoadError, MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hour-limits.html',
})
export class HourLimits implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly edited = output<void>();
  /** Why the limits are not here: the page says it, with "Try again". */
  readonly loadError = signal<string | null>(null);

  protected readonly groups = GROUPS;
  protected readonly limits = signal<HourLimitsView | null>(null);
  protected readonly values = signal<Values | null>(null);
  readonly loaded = computed(() => this.values() !== null);
  protected readonly errors = signal<Partial<Record<Field, string>>>({});
  protected readonly changed = computed(() =>
    changedText(this.limits()?.changedAt, this.limits()?.changedBy),
  );

  protected readonly historyOpen = signal(false);
  protected readonly history = signal<{ text: string; when: string }[] | null>(null);
  protected readonly historyError = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loadError.set(null);
    this.http.get<HourLimitsView>('/api/v1/hour-limits').subscribe({
      next: (limits) => {
        this.limits.set(limits);
        this.values.set(textsOf(limits));
      },
      error: (error: unknown) => this.loadError.set(`Could not load the hour limits. ${whyNot(error)}`),
    });
  }

  /** Whether a field has another number than the one saved. */
  isChanged(): boolean {
    const [limits, values] = [this.limits(), this.values()];
    if (!limits || !values) {
      return false;
    }
    const saved = textsOf(limits);
    return FIELDS.some((field) => Number(values[field]) !== Number(saved[field]));
  }

  /** Says what is wrong under each field, and puts the keyboard on the first one. */
  isValid(): boolean {
    const values = this.values();
    const wrong = values
      ? FIELDS.map((field) => [field, problem(values[field])] as const).filter(([, code]) => code)
      : [];
    this.showErrors(wrong.map(([field, code]) => ({ field, code: code! })));
    return wrong.length === 0;
  }

  save(): Observable<HourLimitsView> {
    const values = this.values()!;
    const hours = (field: Field) => Number(values[field]);
    return this.http
      .put<HourLimitsView>('/api/v1/hour-limits', {
        weeklyHours: {
          professional: hours('weeklyHours.professional'),
          volunteer: hours('weeklyHours.volunteer'),
        },
        extraHours: {
          professional: hours('extraHours.professional'),
          volunteer: hours('extraHours.volunteer'),
        },
      })
      .pipe(
        tap({
          next: (limits) => {
            this.limits.set(limits);
            if (this.historyOpen()) {
              this.loadHistory();
            }
          },
          error: (refused: HttpErrorResponse) =>
            this.showErrors(refused.status === 400 ? (refused.error?.errors ?? []) : []),
        }),
      );
  }

  protected edit(field: Field, value: string): void {
    this.values.update((current) => current && { ...current, [field]: value });
    this.errors.update((current) => ({ ...current, [field]: undefined }));
    this.edited.emit();
  }

  protected toggleHistory(): void {
    this.historyOpen.update((open) => !open);
    if (this.historyOpen()) {
      this.loadHistory();
    }
  }

  protected loadHistory(): void {
    this.historyError.set(null);
    this.http.get<HourLimitChange[]>('/api/v1/hour-limits/history').subscribe({
      next: (changes) =>
        this.history.set(
          changes.map((change) => {
            const at = new Date(change.changedAt);
            return {
              text: `${LIMIT_LABELS[change.limit]}: ${change.oldValue}\u00a0h to ${change.newValue}\u00a0h`,
              when: `${change.changedBy}, ${DAY.format(at)}, ${CLOCK.format(at)}`,
            };
          }),
        ),
      error: (error: unknown) => this.historyError.set(`Could not load the history. ${whyNot(error)}`),
    });
  }

  private showErrors(wrong: { field: string; code: string }[]): void {
    this.errors.set(
      Object.fromEntries(
        wrong.map(({ field, code }) => [field, ERRORS[code] ?? ERRORS['invalid']]),
      ),
    );
    if (wrong.length > 0) {
      afterNextRender(
        () => this.host.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        {
          injector: this.injector,
        },
      );
    }
  }
}

function textsOf(limits: HourLimitsView): Values {
  return {
    'weeklyHours.volunteer': String(limits.weeklyHours.volunteer),
    'extraHours.volunteer': String(limits.extraHours.volunteer),
    'weeklyHours.professional': String(limits.weeklyHours.professional),
    'extraHours.professional': String(limits.extraHours.professional),
  };
}

/** The API's own codes (HourLimitsService), so the page and the API say the same. */
function problem(text: string): string | null {
  const value = text.trim();
  if (value === '') {
    return 'required';
  }
  if (!/^-?\d+$/.test(value)) {
    return 'invalid';
  }
  const hours = Number(value);
  if (hours < MIN_HOURS) {
    return 'too_small';
  }
  return hours > MAX_HOURS ? 'too_large' : null;
}
