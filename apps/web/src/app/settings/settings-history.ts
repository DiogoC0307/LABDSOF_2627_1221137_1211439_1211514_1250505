import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { forkJoin } from 'rxjs';
import { dateFormat } from '../shared/dates';
import { Text } from '../shared/language';
import { LoadError, whyNot } from '../shared/load-error';
import { HISTORY, decimal, roleLabel } from './texts';

interface Made {
  changedBy: string;
  changedAt: string;
}

/** One limit that changed, as GET /api/v1/hour-limits/history lists it. */
interface HourLimitChange extends Made {
  limit: keyof ReturnType<typeof HISTORY>['limits'];
  oldValue: number;
  newValue: number;
}

/** One setting of the three cards at the top that changed, as GET /api/v1/corps-settings/history lists it. */
interface SettingChange extends Made {
  setting: keyof ReturnType<typeof HISTORY>['settings'];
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

const WHEN = dateFormat({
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
        <h2 id="settings-history-title" class="m-0 text-[18px] font-bold text-ink">{{ t().title }}</h2>
        <button type="button" class="hide" [attr.aria-label]="t().hide" (click)="toggle('.show')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        </button>
      </div>
      @if (error(); as text) {
        <app-load-error class="mt-2" [text]="text" [title]="title()" (retry)="load()" />
      } @else if (saves()?.length === 0) {
        <p class="m-0 mt-2 text-[15px] text-ink-muted">{{ t().none }}</p>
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
      <span class="sr-only">{{ t().show }}&ngsp;</span><span>{{ t().title }}</span>
    </button>
  `,
  styleUrl: './settings-history.css',
  host: { '[class.closed]': 'closed()' },
})
export class SettingsHistory implements OnInit {
  protected readonly t = HISTORY;
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Where the focus goes when "Try again" goes away. */
  readonly title = input.required<{ focus(): void }>();
  protected readonly closed = signal(false);
  private readonly read = signal<{ limits: HourLimitChange[]; settings: SettingChange[] } | null>(null);
  // null until they are read
  protected readonly saves = computed<Save[] | null>(() => {
    const read = this.read();
    return read && savesOf([...read.settings.map(settingChanged), ...read.limits.map(limitChanged)]);
  });
  protected readonly error = signal<Text | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.error.set(null);
    forkJoin([
      this.http.get<HourLimitChange[]>('/api/v1/hour-limits/history'),
      this.http.get<SettingChange[]>('/api/v1/corps-settings/history'),
    ]).subscribe({
      next: ([limits, settings]) => this.read.set({ limits, settings }),
      error: (error: unknown) => this.error.set(() => `${HISTORY().notLoaded} ${whyNot(error)}`),
    });
  }

  /** The button pressed goes away: the focus goes to the one that undoes it. */
  protected toggle(other: '.show' | '.hide'): void {
    this.closed.update((closed) => !closed);
    afterNextRender(() => this.host.querySelector<HTMLElement>(other)!.focus(), { injector: this.injector });
  }
}

function limitChanged({ limit, oldValue, newValue, changedBy, changedAt }: HourLimitChange): Change {
  const { limits, fromTo } = HISTORY();
  return { name: limits[limit], values: fromTo(`${oldValue}\u00a0h`, `${newValue}\u00a0h`), changedBy, changedAt };
}

function settingChanged({ setting, oldValue, newValue, changedBy, changedAt }: SettingChange): Change {
  return { name: HISTORY().settings[setting], values: valuesOf(setting, oldValue, newValue), changedBy, changedAt };
}

function valuesOf(setting: SettingChange['setting'], old: string, now: string): string {
  const { fromTo, on, off } = HISTORY();
  switch (setting) {
    case 'APPROVAL_REQUIRED':
      return fromTo(old === 'true' ? on : off, now === 'true' ? on : off);
    case 'APPROVING_ROLES':
      return rolesChanged(old, now);
    case 'OVERLOAD_MULTIPLE':
      return fromTo(decimal(Number(old)), decimal(Number(now)));
    case 'OVERLOAD_MINIMUM': // The API keeps the number that warns; the page shows how many are allowed before it
      return fromTo(String(Number(old) - 1), String(Number(now) - 1));
    default:
      return fromTo(old, now);
  }
}

function rolesChanged(old: string, now: string): string {
  const { added, removed } = HISTORY();
  const [before, after] = [old, now].map((roles) => roles.split(',').filter(Boolean));
  return [
    ...after.filter((role) => !before.includes(role)).map((role) => added(roleLabel(role))),
    ...before.filter((role) => !after.includes(role)).map((role) => removed(roleLabel(role))),
  ].join(', ');
}

/** "Save changes" sends the limits and the other settings one after the other: what one person saved in a minute is one save. */
function savesOf(changes: Change[]): Save[] {
  const saves: Save[] = [];
  for (const change of changes.sort((a, b) => Date.parse(b.changedAt) - Date.parse(a.changedAt))) {
    const [when, by] = [WHEN(new Date(change.changedAt)), change.changedBy];
    const last = saves.at(-1);
    if (last?.when === when && last.by === by) {
      last.changes.push(change);
    } else {
      saves.push({ when, by, changes: [change] });
    }
  }
  return saves;
}
