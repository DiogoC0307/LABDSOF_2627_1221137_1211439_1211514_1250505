import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, NavigationSkipped, Params, Router } from '@angular/router';
import { filter } from 'rxjs';
import { WeekSchedule } from './week-schedule';
import { mondayOfParam, weekParam } from './week-address';
import { CoverBalance } from '../cover-balance/cover-balance';
import { AuthService } from '../auth/auth.service';
import { formatLisbonClock } from '../unavailability/lisbon-time';

interface TodayRisk {
  dico: string;
  rcm: number | null;
  fetchedAt: string | null;
  dataAgeHours: number | null;
  source: string;
  assumedHigher: boolean;
}

/** A member's two views of the week (SCRUM-67): their own shifts, or the whole schedule. */
export type ScheduleView = 'mine' | 'week';

const VIEWS: readonly { view: ScheduleView; label: string }[] = [
  { view: 'mine', label: 'My Shifts' },
  { view: 'week', label: 'Weekly Schedule' },
];

const RISK_LABELS: Record<number, string> = {
  1: 'low',
  2: 'moderate',
  3: 'high',
  4: 'very high',
  5: 'maximum',
};

/**
 * The week's schedule (SCRUM-65), with today's fire risk for the supervisor on the right of its week bar
 * (SCRUM-76). Risk does not change the schedule (ADR 0013).
 *
 * Everyone but the supervisor switches between My Shifts and Weekly Schedule (SCRUM-67); the view is kept in the
 * address (?view=week), so a reload stays on it. The supervisor has the whole week only, to edit and publish. The week
 * is in the address too, when it is not this one (SCRUM-221).
 */
@Component({
  selector: 'app-schedule',
  imports: [WeekSchedule, CoverBalance],
  templateUrl: './schedule.html',
  styleUrl: './schedule.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col flex-1 min-h-0' }, // Passes the height the page leaves under the menu on to the week.
})
export class Schedule implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly views = VIEWS;
  protected readonly view = signal<ScheduleView>('mine');
  protected readonly monday = signal(''); // Of the week in the address

  protected readonly risk = signal<TodayRisk | null>(null);

  /** "Fire risk today: very high (4)" and the time it was updated, "07:00" (SCRUM-76). */
  protected readonly riskLine = computed(() => {
    const risk = this.risk();
    if (!this.auth.isSupervisor() || risk?.rcm == null || !risk.fetchedAt) {
      return null;
    }
    const label = RISK_LABELS[risk.rcm] ?? String(risk.rcm);
    return { level: `Fire risk today: ${label} (${risk.rcm})`, updated: formatLisbonClock(risk.fetchedAt) };
  });

  protected readonly riskAge = computed(() => {
    const hours = this.risk()?.dataAgeHours;
    if (hours == null) {
      return null;
    }
    return hours < 1 ? 'less than 1 h' : `${Math.floor(hours)} h`;
  });

  constructor() {
    this.followAddress();
    // While the page is open: a notification opens its week, and Back returns. "/" again, on a page open since last week,
    // is the week of now
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd || event instanceof NavigationSkipped),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.followAddress());
  }

  ngOnInit(): void {
    this.loadRisk();
  }

  private followAddress(): void {
    const address = this.route.snapshot.queryParamMap;
    this.view.set(address.get('view') === 'week' ? 'week' : 'mine');
    this.monday.set(mondayOfParam(address.get('week')));
  }

  /** The week chosen on the page. */
  protected keepWeek(monday: string): void {
    this.monday.set(monday);
    this.keepInAddress({ week: weekParam(monday) });
  }

  /** Shows the other view. */
  protected show(view: ScheduleView): void {
    if (view === this.view()) {
      return;
    }
    this.view.set(view);
    this.keepInAddress({ view: view === 'week' ? 'week' : null });
  }

  /** Without a new history entry. */
  private keepInAddress(queryParams: Params): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Supervisor only. A failure leaves the week on screen (ADR 0013: risk does not block the schedule). */
  private loadRisk(): void {
    if (!this.auth.isSupervisor()) {
      return;
    }
    this.http.get<TodayRisk>('/api/v1/risk/today').subscribe({
      next: (risk) => this.risk.set(risk),
      error: () => this.risk.set(null),
    });
  }
}
