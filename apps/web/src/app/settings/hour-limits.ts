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
import { HourField } from './hour-field';

type ServiceType = 'volunteer' | 'professional';
type Rest = 'afterShortShift' | 'afterDayShift' | 'afterNightShift' | 'afterFullDayShift';

/** The hour limits (SCRUM-177) and the minimum rest (SCRUM-203) as GET and PUT /api/v1/hour-limits carry them. */
export interface HourLimitsView {
  weeklyHours: Record<ServiceType, number>;
  extraHours: Record<ServiceType, number>;
  volunteerShift: { shorterThan: number };
  minimumRest: Record<Rest, number>;
  changedBy: string | null;
  changedAt: string | null;
  minimumRestChangedBy: string | null;
  minimumRestChangedAt: string | null;
}

/** One value that changed, as GET /api/v1/hour-limits/history lists it, the newest first. */
interface HourLimitChange {
  limit: string;
  oldValue: number;
  newValue: number;
  changedBy: string;
  changedAt: string;
}

/** The fields, by the names the API gives them in its errors. */
type Field =
  | `${'weeklyHours' | 'extraHours'}.${ServiceType}`
  | 'volunteerShift.shorterThan'
  | `minimumRest.${Rest}`;
type Values = Record<Field, string>;

interface FieldOption {
  field: Field;
  id: string;
  label: string;
  max: number;
}

interface Section {
  id: 'hour-limits' | 'minimum-rest';
  name: string;
  hint: string;
  /** The fields of each group in rows of two at most. */
  groups: readonly { name?: string; rows: readonly (readonly FieldOption[])[] }[];
}

const MIN_HOURS = 1;
const MAX_WEEK = 168;
const MAX_VOLUNTEER_SHIFT = 24;
const MAX_REST = 72;

const SECTIONS: readonly Section[] = [
  {
    id: 'hour-limits',
    name: 'Hour limits',
    hint:
      `Whole hours, from 1 to ${MAX_WEEK}. The shift limit of volunteers: from 1 to ${MAX_VOLUNTEER_SHIFT}. ` +
      'The next check uses the new weekly and shift limits.',
    groups: [
      {
        name: 'Volunteers',
        rows: [
          [
            {
              field: 'weeklyHours.volunteer',
              id: 'weekly-volunteer',
              label: 'Per week',
              max: MAX_WEEK,
            },
            {
              field: 'extraHours.volunteer',
              id: 'extra-volunteer',
              label: 'Extra per week',
              max: MAX_WEEK,
            },
          ],
          [
            {
              field: 'volunteerShift.shorterThan',
              id: 'volunteer-shift',
              label: 'Shift shorter than',
              max: MAX_VOLUNTEER_SHIFT,
            },
          ],
        ],
      },
      {
        name: 'Professionals',
        rows: [
          [
            {
              field: 'weeklyHours.professional',
              id: 'weekly-professional',
              label: 'Per week',
              max: MAX_WEEK,
            },
            {
              field: 'extraHours.professional',
              id: 'extra-professional',
              label: 'Extra per week',
              max: MAX_WEEK,
            },
          ],
        ],
      },
    ],
  },
  {
    id: 'minimum-rest',
    name: 'Minimum rest',
    hint:
      `Hours of rest before the next shift: whole hours, from 1 to ${MAX_REST}. The next check uses the new values. ` +
      'A published week stays as it is until it is published again.',
    groups: [
      {
        rows: [
          [
            {
              field: 'minimumRest.afterShortShift',
              id: 'rest-short-shift',
              label: 'After a shift under 12\u00a0h, and any volunteer shift',
              max: MAX_REST,
            },
          ],
        ],
      },
      {
        name: 'Professionals',
        rows: [
          [
            {
              field: 'minimumRest.afterDayShift',
              id: 'rest-day-shift',
              label: 'After a day shift of 12\u00a0h or more',
              max: MAX_REST,
            },
            {
              field: 'minimumRest.afterNightShift',
              id: 'rest-night-shift',
              label: 'After a night shift of 12\u00a0h or more',
              max: MAX_REST,
            },
          ],
          [
            {
              field: 'minimumRest.afterFullDayShift',
              id: 'rest-full-day-shift',
              label: 'After a 24\u00a0h shift',
              max: MAX_REST,
            },
          ],
        ],
      },
    ],
  },
];
const FIELDS = SECTIONS.flatMap((section) => section.groups.flatMap((group) => group.rows.flat()));

const LIMIT_LABELS: Readonly<Record<string, string>> = {
  WEEKLY_VOLUNTEER: 'Volunteers, per week',
  EXTRA_VOLUNTEER: 'Volunteers, extra per week',
  VOLUNTEER_SHIFT_LIMIT: 'Volunteers, shift shorter than',
  WEEKLY_PROFESSIONAL: 'Professionals, per week',
  EXTRA_PROFESSIONAL: 'Professionals, extra per week',
  REST_AFTER_SHORT_SHIFT: 'Rest after a shift under 12\u00a0h, and any volunteer shift',
  REST_AFTER_DAY_SHIFT: 'Professionals, rest after a day shift of 12\u00a0h or more',
  REST_AFTER_NIGHT_SHIFT: 'Professionals, rest after a night shift of 12\u00a0h or more',
  REST_AFTER_FULL_DAY_SHIFT: 'Professionals, rest after a 24\u00a0h shift',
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
 * The corps' hour limits (SCRUM-177), with how long a volunteer's shift may be, and the minimum rest after a shift
 * (SCRUM-203): who changed each section last, and one history. The page around it has the one "Save changes" and calls save().
 */
@Component({
  selector: 'app-hour-limits',
  imports: [HourField, LoadError, MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hour-limits.html',
  host: { class: 'contents' }, // Its sections are spaced as those of the page
})
export class HourLimits implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly edited = output<void>();
  /** Why the limits are not here: the page says it, with "Try again". */
  readonly loadError = signal<string | null>(null);

  protected readonly sections = SECTIONS;
  protected readonly limits = signal<HourLimitsView | null>(null);
  protected readonly values = signal<Values | null>(null);
  readonly loaded = computed(() => this.values() !== null);
  protected readonly errors = signal<Partial<Record<Field, string>>>({});
  protected readonly changed = computed<Record<Section['id'], string>>(() => {
    const limits = this.limits();
    return {
      'hour-limits': changedText(limits?.changedAt, limits?.changedBy),
      'minimum-rest': changedText(limits?.minimumRestChangedAt, limits?.minimumRestChangedBy),
    };
  });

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
      error: (error: unknown) =>
        this.loadError.set(`Could not load the hour limits and the minimum rest. ${whyNot(error)}`),
    });
  }

  /** Whether a field has another number than the one saved. */
  isChanged(): boolean {
    const [limits, values] = [this.limits(), this.values()];
    if (!limits || !values) {
      return false;
    }
    const saved = textsOf(limits);
    return FIELDS.some(({ field }) => Number(values[field]) !== Number(saved[field]));
  }

  /** Says what is wrong under each field, and puts the keyboard on the first one. */
  isValid(): boolean {
    const values = this.values();
    const wrong = values
      ? FIELDS.map(({ field, max }) => [field, problem(values[field], max)] as const).filter(
          ([, code]) => code,
        )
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
        volunteerShift: { shorterThan: hours('volunteerShift.shorterThan') },
        minimumRest: {
          afterShortShift: hours('minimumRest.afterShortShift'),
          afterDayShift: hours('minimumRest.afterDayShift'),
          afterNightShift: hours('minimumRest.afterNightShift'),
          afterFullDayShift: hours('minimumRest.afterFullDayShift'),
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
      error: (error: unknown) =>
        this.historyError.set(`Could not load the history. ${whyNot(error)}`),
    });
  }

  private showErrors(wrong: { field: string; code: string }[]): void {
    this.errors.set(
      Object.fromEntries(wrong.map(({ field, code }) => [field, message(field, code)])),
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
    'volunteerShift.shorterThan': String(limits.volunteerShift.shorterThan),
    'minimumRest.afterShortShift': String(limits.minimumRest.afterShortShift),
    'minimumRest.afterDayShift': String(limits.minimumRest.afterDayShift),
    'minimumRest.afterNightShift': String(limits.minimumRest.afterNightShift),
    'minimumRest.afterFullDayShift': String(limits.minimumRest.afterFullDayShift),
  };
}

/** The API's own codes (HourLimitsService), so the page and the API say the same. */
function problem(text: string, max: number): string | null {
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
  return hours > max ? 'too_large' : null;
}

/** What to write under the field for one of those codes. */
function message(field: string, code: string): string {
  if (code === 'required') {
    return 'Enter the hours.';
  }
  const max = FIELDS.find((each) => each.field === field)?.max;
  return code === 'too_small' || code === 'too_large'
    ? `Use a number from ${MIN_HOURS} to ${max}.`
    : 'Use a whole number.';
}
