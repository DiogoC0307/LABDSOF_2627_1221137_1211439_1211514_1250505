import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatList, MatListItem } from '@angular/material/list';
import { WeekSchedule } from './week-schedule';
import { AuthService } from '../auth/auth.service';
import { formatLisbonClock } from '../unavailability/lisbon-time';
import { scheduleDialogConfig } from './schedule-dialogs';
import { SwapDialog } from './swap-dialog';

/** Re-read today's roster inside the one-minute window (TC-SCRUM-78-02). Cover is not this screen. */
export const TODAY_REFRESH_MS = 30_000;

interface Slot {
  id: string;
  role: string;
  status: string;
  /**
   * Assigned member, once SCRUM-65 puts it on the roster. GET /api/v1/piquetes sends memberId.
   * Contacts and reasons are never read: a member sees the name and the function only (SCRUM-78, 09).
   */
  memberId?: string | null;
  memberName?: string | null;
}

interface Piquete {
  id: string;
  dutyDate: string;
  slots: Slot[];
}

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
 * The week's schedule (SCRUM-65), today's fire risk for the supervisor (SCRUM-76), and today's
 * filled and open slots (SCRUM-78). Risk does not change the schedule (ADR 0013).
 */
@Component({
  selector: 'app-schedule',
  imports: [WeekSchedule, MatCard, MatCardContent, MatList, MatListItem, MatButton],
  templateUrl: './schedule.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col flex-1 min-h-0' }, // Passes the height the page leaves under the menu on to the week.
  styles: `
    mat-list-item {
      height: auto;
      white-space: normal;
    }
  `,
})
export class Schedule implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  protected readonly auth = inject(AuthService);

  protected readonly piquetes = signal<Piquete[]>([]);
  protected readonly risk = signal<TodayRisk | null>(null);

  protected readonly today = computed(() => new Date().toISOString().slice(0, 10));
  protected readonly todayPiquete = computed(
    () => this.piquetes().find((piquete) => piquete.dutyDate === this.today()) ?? null,
  );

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

  private refreshTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.reload();
    this.loadRisk();
    // GET /api/v1/piquetes is the roster that already exists. Fire risk is not re-fetched here (SCRUM-76).
    this.refreshTimer = window.setInterval(() => this.reload(), TODAY_REFRESH_MS);
  }

  ngOnDestroy(): void {
    if (this.refreshTimer !== null) {
      window.clearInterval(this.refreshTimer);
    }
  }

  /** A slot nobody is assigned to. SCRUM-65 is what will set this status for a real open seat. */
  protected isOpen(slot: Slot): boolean {
    return slot.status === 'OPEN';
  }

  /** The member's name when the roster carries one. Blank is treated as missing. */
  protected memberName(slot: Slot): string | null {
    const name = slot.memberName?.trim();
    return name ? name : null;
  }

  /** Their own published slot on today: they can ask a colleague to swap it (SCRUM-68). */
  protected canAskSwap(slot: Slot): boolean {
    const memberId = this.auth.session()?.memberId;
    return Boolean(memberId) && slot.memberId === memberId && !this.isOpen(slot);
  }

  protected askSwap(slot: Slot): void {
    this.dialog.open(SwapDialog, scheduleDialogConfig({ kind: 'ask', slotId: slot.id }, 'dialog'));
  }

  /** Today's slots only. The week view keeps its own cache (SCRUM-65). */
  private reload(): void {
    this.http.get<Piquete[]>('/api/v1/piquetes').subscribe({
      next: (list) => this.piquetes.set(list),
      error: () => {
        // A failed refresh leaves the week and the last today list on screen.
      },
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
