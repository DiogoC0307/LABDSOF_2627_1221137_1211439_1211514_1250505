import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { EMPTY, Observable, Subscription, catchError, finalize, map, switchMap, tap, timer } from 'rxjs';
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
  /**
   * Whether it waits for the member's answer (SCRUM-228); while it does, it can't be cleared. On a request to cover that
   * they have read it is always false, and says nothing. Not there while an older escala-api answers.
   */
  needsAnswer?: boolean;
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

  // As the API gave them, the newest first, and those that are being cleared
  private readonly received = signal<AppNotification[]>([]);
  private readonly leaving = signal<ReadonlySet<string>>(new Set());

  readonly list = computed(() => this.received().filter((each) => !this.leaving().has(each.id)));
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

  /**
   * Clears one (SCRUM-228). It leaves the list at once, and is back in it when the API does not clear it. Gives the moment
   * that undoes it.
   */
  clear(id: string): Observable<string> {
    return this.leave(new Set([id]), `/api/v1/notifications/${id}/clear`, null);
  }

  /**
   * The same with all that need no answer, those with these ids and the older ones that the list does not have. Up to the
   * newest one here: one that comes meanwhile was not seen, and stays.
   */
  clearAll(ids: readonly string[]): Observable<string> {
    // The text that came: a Date would lose the microseconds, and leave the newest one there
    return this.leave(new Set(ids), '/api/v1/notifications/clear', { upTo: this.received()[0].createdAt });
  }

  /** Brings back what was cleared at that moment. Done when the list has them again. */
  undoClear(clearedAt: string): Observable<void> {
    return this.http.post('/api/v1/notifications/clear/undo', { clearedAt }).pipe(
      tap(() => this.polling?.unsubscribe()), // What was asked before does not have them
      switchMap(() => this.http.get<AppNotification[]>('/api/v1/notifications')),
      map((list) => this.received.set(list)),
      finalize(() => this.poll(NOTIFICATIONS_EVERY_MS)),
    );
  }

  private leave(ids: ReadonlySet<string>, path: string, body: object | null): Observable<string> {
    this.leaving.update((all) => new Set([...all, ...ids]));
    return this.http.post<{ clearedAt: string }>(path, body).pipe(
      map(({ clearedAt }) => {
        this.received.update((list) => list.filter((each) => !ids.has(each.id)));
        return clearedAt;
      }),
      finalize(() => {
        this.leaving.update((all) => new Set([...all].filter((id) => !ids.has(id))));
        this.poll(); // What was asked before still has them. And older ones may show now, or one may need an answer
      }),
    );
  }

  /** Asks for the list again now, after it failed to load. */
  retry(): void {
    this.restart(this.auth.session()?.memberId ?? null);
  }

  private setRead(ids: ReadonlySet<string>, read: boolean): void {
    this.received.update((list) => list.map((each) => (ids.has(each.id) ? { ...each, read } : each)));
  }

  private rollBack(ids: ReadonlySet<string>): void {
    this.setRead(ids, false);
    this.snackBar.open(BELL().markReadFailed, undefined, { duration: 6000 });
  }

  private restart(memberId: string | null): void {
    this.received.set([]);
    this.status.set('loading');
    this.poll(0, memberId);
  }

  /** Asks for the list, now or after that time, and then every 30 seconds. */
  private poll(first = 0, memberId = this.auth.session()?.memberId ?? null): void {
    this.polling?.unsubscribe();
    if (memberId === null) {
      return;
    }
    this.polling = timer(first, NOTIFICATIONS_EVERY_MS)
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
        this.received.set(list);
        this.status.set('ready');
      });
  }
}
