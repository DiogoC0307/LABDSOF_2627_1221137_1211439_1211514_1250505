import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { WeekSchedule } from './week-schedule';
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

const RISK_LABELS: Record<number, string> = {
  1: 'low',
  2: 'moderate',
  3: 'high',
  4: 'very high',
  5: 'maximum',
};

/**
 * The Schedule page: the week's schedule (SCRUM-65) and today's fire risk for the supervisor (SCRUM-76).
 * The week view keeps the last loaded week readable offline (RNF06). Risk does not change the schedule (ADR 0013).
 */
@Component({
  selector: 'app-schedule',
  imports: [WeekSchedule],
  templateUrl: './schedule.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col flex-1 min-h-0' }, // Passes the height the page leaves under the menu on to the week.
})
export class Schedule implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly auth = inject(AuthService);
  protected readonly risk = signal<TodayRisk | null>(null);

  /** "Fire risk: 4 (very high) - updated hh:mm - Source: IPMA" (SCRUM-76). */
  protected readonly riskLine = computed(() => {
    const risk = this.risk();
    if (!this.auth.isSupervisor() || risk?.rcm == null || !risk.fetchedAt) {
      return null;
    }
    const label = RISK_LABELS[risk.rcm] ?? String(risk.rcm);
    return `Fire risk: ${risk.rcm} (${label}) - updated ${formatLisbonClock(risk.fetchedAt)} - Source: IPMA`;
  });

  protected readonly riskAge = computed(() => {
    const hours = this.risk()?.dataAgeHours;
    if (hours == null) {
      return null;
    }
    return `${Math.floor(hours)} h`;
  });

  ngOnInit(): void {
    this.loadRisk();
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
