import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';
import { forkJoin } from 'rxjs';
import { RANK_LABELS } from '../shared/labels';
import { LoadError, whyNot } from '../shared/load-error';

interface Made {
  changedBy: string;
  changedAt: string;
}

/** One limit that changed, as GET /api/v1/hour-limits/history lists it. */
interface HourLimitChange extends Made {
  limit: string;
  oldValue: number;
  newValue: number;
}

/** One setting of the three cards at the top that changed, as GET /api/v1/corps-settings/history lists it. */
interface SettingChange extends Made {
  setting: string;
  oldValue: string;
  newValue: string;
}

interface Change extends Made {
  name: string;
  values: string;
}

/** What was saved together: when, by whom, and each value. */
interface Save {
  when: string;
  by: string;
  changes: Change[];
}

const LIMIT_LABELS: Readonly<Record<string, string>> = {
  WEEKLY_VOLUNTEER: 'Volunteers, maximum weekly hours',
  EXTRA_VOLUNTEER: 'Volunteers, maximum weekly extra hours',
  VOLUNTEER_SHIFT_LIMIT: 'Volunteers, maximum shift hours',
  WEEKLY_PROFESSIONAL: 'Professionals, maximum weekly hours',
  EXTRA_PROFESSIONAL: 'Professionals, maximum weekly extra hours',
  REST_AFTER_VOLUNTEER_SHIFT: 'Volunteers, rest before next shift',
  REST_AFTER_SHORT_SHIFT: 'Professionals, rest after less than 12\u00a0h',
  REST_AFTER_DAY_SHIFT: 'Professionals, rest after a day shift of 12\u00a0h or more',
  REST_AFTER_NIGHT_SHIFT: 'Professionals, rest after a night shift of 12\u00a0h or more',
  REST_AFTER_FULL_DAY_SHIFT: 'Professionals, rest after 24\u00a0h or more',
};

const onOff = (value: string) => (value === 'true' ? 'On' : 'Off');
const SETTINGS: Readonly<Record<string, { name: string; values: (old: string, now: string) => string }>> = {
  APPROVAL_REQUIRED: { name: 'Supervisor approval', values: (old, now) => `${onOff(old)} to ${onOff(now)}` },
  APPROVING_ROLES: { name: 'Who can approve', values: rolesChanged },
  OVERLOAD_MULTIPLE: {
    name: 'Cover warnings, times the average',
    values: (old, now) => `${Number(old)} to ${Number(now)}`,
  },
  // The API keeps the number that warns; the page shows how many are allowed before it
  OVERLOAD_MINIMUM: {
    name: 'Cover warnings, times allowed without warnings',
    values: (old, now) => `${Number(old) - 1} to ${Number(now) - 1}`,
  },
  CERTIFICATION_WARNING_DAYS: {
    name: 'Certification warning, days before expiration',
    values: (old, now) => `${old} to ${now}`,
  },
  COVER_ALERT_WAIT_MINUTES: {
    name: 'Alert that nobody can cover, minutes to wait',
    values: (old, now) => `${old} to ${now}`,
  },
};

const WHEN = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * Every change to the settings (SCRUM-177, SCRUM-203), the newest first: a sidebar at the right of the screen that closes
 * to its side or, on a narrow screen, a card under the settings.
 */
@Component({
  selector: 'app-settings-history',
  imports: [LoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- It takes the focus, so that the keyboard can scroll it (WCAG 2.1.1) -->
    <section
      id="settings-history"
      class="panel focus-visible:-outline-offset-2"
      aria-labelledby="settings-history-title"
      tabindex="0"
      [inert]="closed()"
    >
      <div class="flex items-center justify-between gap-2">
        <h2 id="settings-history-title" class="m-0 text-[18px] font-bold text-ink">Changes</h2>
        <button type="button" class="hide" aria-label="Hide changes" (click)="toggle('.show')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
      @if (error(); as text) {
        <app-load-error class="mt-2" [text]="text" [title]="title()" (retry)="load()" />
      } @else if (saves()?.length === 0) {
        <p class="m-0 mt-2 text-[15px] text-ink-muted">No changes yet</p>
      } @else {
        <ol id="settings-history-list" class="m-0 mt-2 list-none p-0">
          @for (save of saves(); track $index) {
            <li class="border-0 border-t-2 border-solid border-ink-muted py-4">
              <h3 class="m-0 text-[16px] font-bold text-ink">{{ save.when }}</h3>
              <p class="m-0 text-[15px] text-ink-muted">{{ save.by }}</p>
              <ul class="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                @for (change of save.changes; track $index) {
                  <li class="text-[15px] text-ink">
                    {{ change.name }}: <strong class="inline-block">{{ change.values }}</strong>
                  </li>
                }
              </ul>
            </li>
          }
        </ol>
      }
    </section>
    <button type="button" class="show" (click)="toggle('.hide')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
      <span class="sr-only">Show </span><span>Changes</span>
    </button>
  `,
  styleUrl: './settings-history.css',
  host: { '[class.closed]': 'closed()' },
})
export class SettingsHistory implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Where the focus goes when "Try again" goes away. */
  readonly title = input.required<{ focus(): void }>();
  protected readonly closed = signal(false);
  protected readonly saves = signal<Save[] | null>(null); // null until they are read
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error.set(null);
    forkJoin([
      this.http.get<HourLimitChange[]>('/api/v1/hour-limits/history'),
      this.http.get<SettingChange[]>('/api/v1/corps-settings/history'),
    ]).subscribe({
      next: ([limits, settings]) =>
        this.saves.set(savesOf([...settings.map(settingChanged), ...limits.map(limitChanged)])),
      error: (error: unknown) => this.error.set(`Could not load the changes. ${whyNot(error)}`),
    });
  }

  /** The button pressed goes away: the focus goes to the one that undoes it. */
  protected toggle(other: '.show' | '.hide'): void {
    this.closed.update((closed) => !closed);
    afterNextRender(() => this.host.querySelector<HTMLElement>(other)!.focus(), { injector: this.injector });
  }
}

function limitChanged({ limit, oldValue, newValue, changedBy, changedAt }: HourLimitChange): Change {
  return { name: LIMIT_LABELS[limit], values: `${oldValue}\u00a0h to ${newValue}\u00a0h`, changedBy, changedAt };
}

function settingChanged({ setting, oldValue, newValue, changedBy, changedAt }: SettingChange): Change {
  const { name, values } = SETTINGS[setting];
  return { name, values: values(oldValue, newValue), changedBy, changedAt };
}

function rolesChanged(old: string, now: string): string {
  const [before, after] = [old, now].map((roles) => roles.split(',').filter(Boolean));
  const label = (role: string) => (role === 'ADMIN' ? 'Admin' : RANK_LABELS[role]);
  return [
    ...after.filter((role) => !before.includes(role)).map((role) => `${label(role)} added`),
    ...before.filter((role) => !after.includes(role)).map((role) => `${label(role)} removed`),
  ].join(', ');
}

/** "Save changes" sends the limits and the other settings one after the other: what one person saved in a minute is one save. */
function savesOf(changes: Change[]): Save[] {
  const saves: Save[] = [];
  for (const change of changes.sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt))) {
    const [when, by] = [WHEN.format(new Date(change.changedAt)), change.changedBy];
    const last = saves.at(-1);
    if (last?.when === when && last.by === by) {
      last.changes.push(change);
    } else {
      saves.push({ when, by, changes: [change] });
    }
  }
  return saves;
}
