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
import { Observable, tap } from 'rxjs';
import { whyNot } from '../shared/load-error';
import { NumberField } from './number-field';

type ServiceType = 'volunteer' | 'professional';
type Rest =
  | 'afterVolunteerShift'
  | 'afterShortShift'
  | 'afterDayShift'
  | 'afterNightShift'
  | 'afterFullDayShift';

/** The hour limits (SCRUM-177) and the minimum rest (SCRUM-203) as GET and PUT /api/v1/hour-limits carry them. */
export interface HourLimitsView {
  weeklyHours: Record<ServiceType, number>;
  extraHours: Record<ServiceType, number>;
  volunteerShift: { shorterThan: number };
  minimumRest: Record<Rest, number>;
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
  /** What the label alone does not say. */
  note?: string;
}

interface Section {
  id: 'hour-limits' | 'minimum-rest';
  name: string;
  /** The fields of each group in rows of two at most. */
  groups: readonly {
    name: string;
    text?: (values: Values) => string;
    rows: readonly (readonly FieldOption[])[];
  }[];
}

const MIN_HOURS = 1;
const MAX_WEEK = 168;
const MAX_VOLUNTEER_SHIFT = 24;
const MAX_REST = 72;

const SECTIONS: readonly Section[] = [
  {
    id: 'hour-limits',
    name: 'Hour limits',
    groups: [
      {
        name: 'Volunteers',
        rows: [
          [
            {
              field: 'volunteerShift.shorterThan',
              id: 'volunteer-shift',
              label: 'Maximum shift hours',
              max: MAX_VOLUNTEER_SHIFT,
              note: 'A shift must be shorter than this.',
            },
          ],
          [
            {
              field: 'weeklyHours.volunteer',
              id: 'weekly-volunteer',
              label: 'Maximum weekly hours',
              max: MAX_WEEK,
            },
            {
              field: 'extraHours.volunteer',
              id: 'extra-volunteer',
              label: 'Maximum weekly extra hours',
              max: MAX_WEEK,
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
              label: 'Maximum weekly hours',
              max: MAX_WEEK,
            },
            {
              field: 'extraHours.professional',
              id: 'extra-professional',
              label: 'Maximum weekly extra hours',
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
    groups: [
      {
        name: 'Volunteers',
        text: (values) =>
          `Volunteers can have shifts of less than ${hoursOf(values['volunteerShift.shorterThan'])}.`,
        rows: [
          [
            {
              field: 'minimumRest.afterVolunteerShift',
              id: 'rest-volunteer-shift',
              label: 'Required before next shift',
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
              field: 'minimumRest.afterShortShift',
              id: 'rest-short-shift',
              label: 'Required after less than 12\u00a0h',
              max: MAX_REST,
            },
            {
              field: 'minimumRest.afterDayShift',
              id: 'rest-day-shift',
              label: 'Required after 12\u00a0h or more, day shift',
              max: MAX_REST,
            },
          ],
          [
            {
              field: 'minimumRest.afterNightShift',
              id: 'rest-night-shift',
              label: 'Required after 12\u00a0h or more, night shift',
              max: MAX_REST,
            },
            {
              field: 'minimumRest.afterFullDayShift',
              id: 'rest-full-day-shift',
              label: 'Required after 24\u00a0h or more',
              max: MAX_REST,
            },
          ],
        ],
      },
    ],
  },
];
const FIELDS = SECTIONS.flatMap((section) => section.groups.flatMap((group) => group.rows.flat()));

/**
 * The corps' hour limits (SCRUM-177), with how long a volunteer's shift may be, and the minimum rest after a shift
 * (SCRUM-203), side by side. The page around it has the one "Save changes" and
 * calls save().
 */
@Component({
  selector: 'app-hour-limits',
  imports: [NumberField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hour-limits.html',
  host: { class: 'flex flex-col gap-4 md:flex-row' },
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
          afterVolunteerShift: hours('minimumRest.afterVolunteerShift'),
          afterShortShift: hours('minimumRest.afterShortShift'),
          afterDayShift: hours('minimumRest.afterDayShift'),
          afterNightShift: hours('minimumRest.afterNightShift'),
          afterFullDayShift: hours('minimumRest.afterFullDayShift'),
        },
      })
      .pipe(
        tap({
          next: (limits) => this.limits.set(limits),
          error: (refused: HttpErrorResponse) =>
            this.showErrors(refused.status === 400 ? (refused.error?.errors ?? []) : []),
        }),
      );
  }

  protected edit({ field, max }: FieldOption, value: string): void {
    this.values.update((current) => current && { ...current, [field]: value });
    // An empty box is not said while the next number is being written
    const code = value.trim() === '' ? null : problem(value, max);
    this.errors.update((current) => ({
      ...current,
      [field]: code ? message(field, code) : undefined,
    }));
    this.edited.emit();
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

/** A number of hours as typed, inside a sentence. */
function hoursOf(text: string): string {
  return `${text.trim() || '?'}\u00a0h`;
}

function textsOf(limits: HourLimitsView): Values {
  return {
    'weeklyHours.volunteer': String(limits.weeklyHours.volunteer),
    'extraHours.volunteer': String(limits.extraHours.volunteer),
    'weeklyHours.professional': String(limits.weeklyHours.professional),
    'extraHours.professional': String(limits.extraHours.professional),
    'volunteerShift.shorterThan': String(limits.volunteerShift.shorterThan),
    'minimumRest.afterVolunteerShift': String(limits.minimumRest.afterVolunteerShift),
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
