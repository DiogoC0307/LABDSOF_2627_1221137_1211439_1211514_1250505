import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY, Subscription, catchError, switchMap, timer } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { PresenceStatus, SlotRole } from '../schedule/piquete';
import { BELL } from './texts';

export type NotificationType =
  | 'WEEKLY_SCHEDULE_PUBLISHED'
  | 'ADDED_TO_SHIFT'
  | 'REMOVED_FROM_SHIFT'
  | 'SHIFT_TIMES_CHANGED'
  | 'SHIFT_CANCELLED'
  | 'SLOT_OPENED'
  | 'COVER_REQUESTED'
  | 'COVER_ESCALATED'
  | 'COVER_FILLED'
  | 'SWAP_REQUESTED'
  | 'SWAP_DECLINED'
  | 'SWAP_APPLIED'
  | 'SHIFT_CONFIRMATION_REQUESTED'
  | 'SHIFT_CONFIRMATION_EXPIRED'
  | 'SWAP_APPROVAL_REQUESTED'
  | 'SWAP_REJECTED'
  | 'COVER_APPROVAL_REQUESTED'
  | 'COVER_APPROVED'
  | 'COVER_REJECTED'
  | 'COVER_ASSIGNED'
  | 'EXTRA_HOURS_REQUESTED'
  | 'EXTRA_HOURS_CONTESTED'
  | 'EXTRA_HOURS_APPROVED'
  | 'EXTRA_HOURS_REJECTED'
  | 'EXTRA_HOURS_REJECTED_AGAIN'
  | 'COVER_OVERLOAD';

/** Why a slot opened (SCRUM-71): its member can't come, or did not confirm in time. */
export type SlotOpening = 'CANNOT_COME' | 'NO_ANSWER';

/** Why nobody covers a slot yet (SCRUM-72): nobody is free and qualified, or nobody accepted in time. */
export type CoverEscalation = 'NO_CANDIDATES' | 'NO_ACCEPTANCE';

/** Why a swap was rejected when no supervisor did it (SCRUM-206): a published week changed one of its two shifts. */
export type SwapEnd = 'SHIFT_CHANGED';

/** A member who covered much more than the corps' average in a month, "2026-12" (SCRUM-83). */
export interface CoverOverload {
  memberName: string;
  covers: number;
  month: string;
  average: number;
  multiple: number;
}

// A notification as GET /api/v1/notifications answers it
export interface AppNotification {
  id: string;
  type: NotificationType;
  week: string;
  shiftId?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  previousStartsAt?: string | null;
  previousEndsAt?: string | null;
  shiftCount?: number | null;
  coverRequestId?: string | null;
  slotId?: string | null; // The slot a SHIFT_CONFIRMATION_REQUESTED asks the member to answer for (SCRUM-70)
  presenceStatus?: PresenceStatus | null; // Set once that slot is no longer UNCONFIRMED, so a refresh does not ask again
  role?: SlotRole | null;
  reason?: SlotOpening | CoverEscalation | SwapEnd | null;
  /** The swap this notification is about (SCRUM-68); null on every other type. */
  swapRequestId?: string | null;
  /** The function of the other shift on a swap notification. */
  counterpartRole?: SlotRole | null;
  /** The extra hours this notification is about (SCRUM-84); left out on every other type. */
  extraHoursId?: string | null;
  /**
   * The supervisor's reason: of a rejection (SCRUM-74, SCRUM-84), or of a direct assignment (SCRUM-86). On SWAP_DECLINED,
   * that the rules refused the swap (SCRUM-219); left out when the colleague declined.
   */
  note?: string | null;
  /** What a COVER_OVERLOAD says; those from before SCRUM-199 have only an English sentence in note. */
  overload?: CoverOverload | null;
  createdAt: string;
  read: boolean;
}

/** Whether the list has been loaded: "loading" until the first answer, "error" when that first request failed. */
export type NotificationsStatus = 'loading' | 'ready' | 'error';

// How often the app verifies for new notifications in milliseconds
export const NOTIFICATIONS_EVERY_MS = 30_000;

/**
 * The signed-in member's notifications
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly snackBar = inject(MatSnackBar);
  private polling?: Subscription;

  readonly list = signal<AppNotification[]>([]);
  readonly status = signal<NotificationsStatus>('loading');
  readonly unread = computed(() => this.list().filter((each) => !each.read).length);

  private readonly follow = effect(() => {
    const memberId = this.auth.session()?.memberId ?? null;
    untracked(() => this.restart(memberId));
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.polling?.unsubscribe());
  }

  /** Marks one notification read at once in the UI; puts it back and says so when the server refuses. */
  markRead(id: string): void {
    if (!this.list().some((each) => each.id === id && !each.read)) {
      return;
    }
    this.setRead(new Set([id]), true);
    this.http.post(`/api/v1/notifications/${id}/read`, null).subscribe({
      error: () => this.rollBack(new Set([id])),
    });
  }

  /** Marks every unread notification read at once in the UI; puts them back and says so when the server refuses. */
  markAllRead(): void {
    const ids = new Set(this.list().filter((each) => !each.read).map((each) => each.id));
    if (ids.size === 0) {
      return;
    }
    this.setRead(ids, true);
    this.http.post('/api/v1/notifications/read', null).subscribe({ error: () => this.rollBack(ids) });
  }

  /** Asks for the list again now, after it failed to load. */
  retry(): void {
    this.restart(this.auth.session()?.memberId ?? null);
  }

  private setRead(ids: ReadonlySet<string>, read: boolean): void {
    this.list.update((list) => list.map((each) => (ids.has(each.id) ? { ...each, read } : each)));
  }

  private rollBack(ids: ReadonlySet<string>): void {
    this.setRead(ids, false);
    this.snackBar.open(BELL().markReadFailed, undefined, { duration: 6000 });
  }

  private restart(memberId: string | null): void {
    this.polling?.unsubscribe();
    this.list.set([]);
    this.status.set('loading');
    if (memberId === null) {
      return;
    }
    this.polling = timer(0, NOTIFICATIONS_EVERY_MS)
      .pipe(
        switchMap(() =>
          this.http.get<AppNotification[]>('/api/v1/notifications').pipe(
            catchError(() => {
              // A failed check after the list loaded keeps the list; the next check tries again
              if (this.status() !== 'ready') {
                this.status.set('error');
              }
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe((list) => {
        this.list.set(list);
        this.status.set('ready');
      });
  }
}
