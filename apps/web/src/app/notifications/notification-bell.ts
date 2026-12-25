import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { Router } from '@angular/router';
import {
  CoverAnswer,
  WAITING_FOR_SUPERVISOR,
  coverAnswer,
  decisionAnswer,
  groupNotifications,
  notificationAge,
  notificationCopy,
  notificationLook,
  answeredPresenceNote,
  presenceAnswer,
} from './notification-text';
import { PresenceDecision } from '../schedule/shift-panel';
import { AppNotification, NotificationService } from './notification.service';
import { scheduleDialogConfig } from '../schedule/schedule-dialogs';
import { RosterChanges } from '../schedule/roster-changes';
import { SwapDialog } from '../schedule/swap-dialog';
import { CHECKING_SWAP, acceptSwap, swapAnswer } from '../schedule/swap-accept';

// How many notifications show before the list scrolls
const ROWS_SHOWN = 4;

// The gap between the bell and the panel, and the space left under the panel above the bottom of the screen
const GAP_BELOW_BELL = 8;
const SCREEN_MARGIN = 16;

// Under the bell, its right edge on the bell's right edge; pushed back on screen when there is no room
const BELOW_RIGHT: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: GAP_BELOW_BELL },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: GAP_BELOW_BELL },
];

// One notification as the list shows it; a request to cover can be accepted from it (SCRUM-73)
interface Row {
  id: string;
  read: boolean;
  title: string;
  detail: string;
  age: string;
  icon: string;
  kind: string;
  coverRequestId: string | null;
  canAccept: boolean;
  swapRequestId: string | null;
  canAcceptSwap: boolean;
  accepting: boolean;
  slotId: string | null;
  canConfirm: boolean;
  /** A swap or cover waiting for this supervisor (SCRUM-74): Approve, or Reject with a reason. */
  approval: { kind: 'swap' | 'cover'; id: string } | null;
  canApprove: boolean;
  canDecide: boolean;
  rejecting: boolean;
  /** Who leaves and who comes in, once read from the swap or the cover request. */
  who: string | null;
  note: string | null;
}

// What happened to Accept on one notification: sent and waiting, or its answer
interface CoverState {
  accepting: boolean;
  answer: CoverAnswer | null;
}

/**
 * The bell in the navbar, with how many notifications are unread, and the dropdown list of them.
 *
 * Opening the list marks nothing read: a member marks one read by opening it, or all with "Mark all as read".
 * Those that were unread when the list opened stay under "New" while it is open.
 */
@Component({
  selector: 'app-notification-bell',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, MatButton, MatIconButton, MatIcon, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './notification-bell.css',
  template: `
    <button
      matIconButton
      type="button"
      class="bell"
      [class.bell--open]="open()"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      #bellButton
      [attr.aria-label]="label()"
      [attr.aria-expanded]="open()"
      aria-haspopup="dialog"
      (click)="toggle()"
    >
      <mat-icon fontSet="material-symbols-outlined">notifications</mat-icon>
      @if (notifications.unread() > 0) {
        <span class="badge" aria-hidden="true">{{ badge() }}</span>
      }
    </button>

    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      [cdkConnectedOverlayHasBackdrop]="true"
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      (backdropClick)="close()"
      (detach)="close()"
      (overlayKeydown)="onKeydown($event)"
    >
      <section class="panel" #panel role="dialog" aria-label="Notifications" cdkTrapFocus [cdkTrapFocusAutoCapture]="true">
        <header class="panel-header">
          <h2 class="panel-title" tabindex="-1" cdkFocusInitial #title>Notifications</h2>
          @if (notifications.unread() > 0) {
            <button matButton type="button" class="text-action" (click)="markAllRead()">Mark all as read</button>
          }
        </header>

        @switch (view()) {
          @case ('loading') {
            <div class="notification-list" aria-busy="true">
              <span class="sr-only">Loading notifications</span>
              @for (each of skeletons; track each) {
                <div class="row row--skeleton motion-safe:animate-pulse" aria-hidden="true">
                  <span class="row-icon bg-[#ecebe7]"></span>
                  <span class="row-text gap-2! pt-0.5">
                    <span class="block h-[17px] w-3/5 rounded-md bg-[#ecebe7]"></span>
                    <span class="block h-3.5 w-[85%] rounded-md bg-[#ecebe7]"></span>
                    <span class="block h-3.5 w-[30%] rounded-md bg-[#ecebe7]"></span>
                  </span>
                </div>
              }
            </div>
          }
          @case ('error') {
            <div class="failed" role="alert">
              <p>Couldn't load notifications.</p>
              <button matButton type="button" class="text-action" (click)="notifications.retry()">Try again</button>
            </div>
          }
          @case ('empty') {
            <div class="empty">
              <span class="empty-icon" aria-hidden="true">
                <mat-icon fontSet="material-symbols-outlined">notifications</mat-icon>
              </span>
              <p class="empty-title">You're all caught up</p>
              <p class="empty-text">
                We'll tell you here when a week's schedule is published or one of your shifts changes.
              </p>
            </div>
          }
          @default {
            <div class="notification-list" #list>
              @if (groups().fresh.length > 0) {
                <h3 class="group-label" id="notifications-new">New</h3>
                <ul class="rows" aria-labelledby="notifications-new">
                  @for (item of groups().fresh; track item.id) {
                    <ng-container *ngTemplateOutlet="row; context: { $implicit: item }" />
                  }
                </ul>
              }
              @if (groups().earlier.length > 0) {
                <h3 class="group-label" id="notifications-earlier">Earlier</h3>
                <ul class="rows" aria-labelledby="notifications-earlier">
                  @for (item of groups().earlier; track item.id) {
                    <ng-container *ngTemplateOutlet="row; context: { $implicit: item }" />
                  }
                </ul>
              }
            </div>
          }
        }
      </section>
    </ng-template>

    <ng-template #row let-item>
      <li>
        <button type="button" class="row" [class.row--unread]="!item.read" (click)="openItem(item)">
          <span class="row-icon" [attr.data-kind]="item.kind" aria-hidden="true">
            <mat-icon fontSet="material-symbols-outlined">{{ item.icon }}</mat-icon>
          </span>
          <span class="row-text">
            <span class="row-title">{{ item.title }}</span>
            <span class="row-detail">{{ item.detail }}</span>
            <span class="row-time">{{ item.age }}</span>
          </span>
          @if (!item.read) {
            <span class="dot" role="img" aria-label="Unread"></span>
          }
        </button>
        @if (item.canAccept || item.canAcceptSwap || item.canConfirm || item.canDecide || item.note || item.who) {
          <div class="cover" [class.cover--unread]="!item.read">
            @if (item.canAccept) {
              <button matButton="filled" type="button" class="accept" [disabled]="item.accepting" (click)="accept(item)">
                Accept
              </button>
            }
            @if (item.canAcceptSwap) {
              <button matButton="filled" type="button" class="accept-swap" [disabled]="item.accepting" (click)="acceptSwap(item)">
                Accept
              </button>
            }
            @if (item.canConfirm) {
              <button matButton="filled" type="button" class="confirm-coming" [disabled]="item.accepting" (click)="confirm(item, 'COMING')">
                I'm coming
              </button>
              <button matButton="outlined" type="button" class="confirm-cannot-come" [disabled]="item.accepting" (click)="confirm(item, 'CANNOT_COME')">
                I can't come
              </button>
            }
            @if (item.who) {
              <p class="approval-who m-0 basis-full text-[15px] leading-[1.4]">{{ item.who }}</p>
            }
            @if (item.canDecide && !item.rejecting) {
              @if (item.canApprove) {
                <button matButton="filled" type="button" class="approve min-h-11" [disabled]="item.accepting" (click)="decide(item, 'approve')">
                  Approve
                </button>
              }
              <button matButton="outlined" type="button" class="reject min-h-11" [disabled]="item.accepting" (click)="startReject(item)">
                Reject
              </button>
            }
            @if (item.canDecide && item.rejecting) {
              <form class="reject-form flex w-full flex-wrap items-center gap-x-3 gap-y-2" novalidate (submit)="$event.preventDefault(); decide(item, 'reject')">
                <label class="reject-label basis-full text-[15px] font-semibold" [attr.for]="'reason-' + item.id">Reason (required)</label>
                <textarea
                  class="reject-reason basis-full rounded-lg border border-[#6b6b6b] px-2.5 py-2 focus-visible:outline-2 focus-visible:outline-offset-1"
                  [id]="'reason-' + item.id"
                  rows="2"
                  maxlength="500"
                  required
                  aria-required="true"
                  [attr.aria-invalid]="reasonMissing(item.id)"
                  [attr.aria-describedby]="reasonMissing(item.id) ? 'reason-error-' + item.id : null"
                  [value]="reasons()[item.id] ?? ''"
                  (input)="setReason(item.id, $any($event.target).value)"
                ></textarea>
                @if (reasonMissing(item.id)) {
                  <p class="reject-error m-0 basis-full text-sm text-[#b3261e]" role="alert" [id]="'reason-error-' + item.id">Write a reason.</p>
                }
                <button matButton="filled" type="submit" class="send-reject min-h-11" [disabled]="item.accepting">Reject</button>
                <button matButton type="button" class="cancel-reject min-h-11" (click)="cancelReject(item)">Cancel</button>
              </form>
            }
            @if (item.note) {
              <output class="cover-note">{{ item.note }}</output>
            }
          </div>
        }
      </li>
    </ng-template>
  `,
})
export class NotificationBell {
  protected readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly roster = inject(RosterChanges);
  protected readonly positions = BELOW_RIGHT;
  protected readonly skeletons = [0, 1, 2];
  protected readonly open = signal(false);

  private readonly bellButton = viewChild.required('bellButton', { read: ElementRef<HTMLElement> });
  private readonly title = viewChild('title', { read: ElementRef<HTMLElement> });
  private readonly panel = viewChild<string, ElementRef<HTMLElement>>('panel', { read: ElementRef });
  private readonly list = viewChild<string, ElementRef<HTMLElement>>('list', { read: ElementRef });

  // Those that were unread when the list opened: they stay under "New" while it is open
  private readonly newWhenOpened = signal<ReadonlySet<string>>(new Set());

  // Accept on each request to cover, by notification
  private readonly covers = signal<Readonly<Record<string, CoverState>>>({});

  // SCRUM-74: the rows whose Reject is open, the reason typed in each, those sent empty, and, for each notification
  // asking for an approval, who leaves and who comes in, and the member whose cover acceptance it is
  private readonly rejecting = signal<ReadonlySet<string>>(new Set());
  protected readonly reasons = signal<Readonly<Record<string, string>>>({});
  private readonly emptyReasons = signal<ReadonlySet<string>>(new Set());
  private readonly names = signal<Readonly<Record<string, string>>>({});
  private readonly awaitingMembers = new Map<string, string>();
  private readonly asked = new Set<string>();

  // Reads who leaves and who comes in, once for each notification asking for an approval, when the list opens: a
  // cover rejected and accepted again by another member brings a new notification, read again
  private readonly readNames = effect(() => {
    if (!this.open()) {
      return;
    }
    for (const each of this.notifications.list()) {
      const approval = approvalOf(each);
      if (!approval || this.asked.has(each.id)) {
        continue;
      }
      this.asked.add(each.id);
      if (approval.kind === 'swap') {
        this.http.get<{ requesterName: string; colleagueName: string }>(`/api/v1/swaps/${approval.id}`).subscribe({
          next: (swap) => this.setName(each.id, `${swap.requesterName} and ${swap.colleagueName} exchange these shifts.`),
          error: () => this.asked.delete(each.id),
        });
      } else {
        this.http
          .get<{
            vacatedMemberName: string | null;
            awaitingMemberId: string | null;
            awaitingMemberName: string | null;
          }>(`/api/v1/cover-requests/${approval.id}`)
          .subscribe({
            next: (cover) => {
              if (cover.awaitingMemberId && cover.awaitingMemberName) {
                this.awaitingMembers.set(each.id, cover.awaitingMemberId);
                this.setName(each.id, `${cover.vacatedMemberName ?? 'A member'} leaves, ${cover.awaitingMemberName} comes in.`);
              }
            },
            error: () => this.asked.delete(each.id),
          });
      }
    }
  });

  protected readonly badge = computed(() => (this.notifications.unread() > 9 ? '9+' : String(this.notifications.unread())));

  protected readonly label = computed(() => {
    const unread = this.notifications.unread();
    return unread === 0 ? 'Notifications' : `Notifications, ${unread} unread`;
  });

  protected readonly view = computed(() => {
    const empty = this.notifications.list().length === 0;
    const status = this.notifications.status();
    if (empty && status === 'loading') {
      return 'loading';
    }
    if (empty && status === 'error') {
      return 'error';
    }
    return empty ? 'empty' : 'list';
  });

  // Worked out again at every check for new notifications (every 30 seconds), so "Just now" does not stay
  protected readonly groups = computed(() => {
    const now = new Date();
    const list = this.notifications.list();
    const { fresh, earlier } = groupNotifications(list, this.newWhenOpened());
    // A request whose shift is covered can no longer be accepted
    const filled = new Set(list.filter((each) => each.type === 'COVER_FILLED').map((each) => each.coverRequestId));
    const covers = this.covers();
    // SCRUM-74: only the newest approval asked for a request can be decided, and none once it was applied
    const applied = new Set(list.filter((each) => each.type === 'SWAP_APPLIED').map((each) => each.swapRequestId));
    const newestApproval = new Map<string, AppNotification>();
    for (const each of list) {
      const approval = approvalOf(each);
      const seen = approval ? newestApproval.get(approval.id) : undefined;
      if (approval && (!seen || Date.parse(each.createdAt) > Date.parse(seen.createdAt))) {
        newestApproval.set(approval.id, each);
      }
    }
    const rejecting = this.rejecting();
    const names = this.names();
    const row = (each: AppNotification): Row => {
      const asked = each.type === 'COVER_REQUESTED' && each.coverRequestId != null;
      const state = covers[each.id];
      const confirming = each.type === 'SHIFT_CONFIRMATION_REQUESTED' && each.slotId != null;
      const swap = each.type === 'SWAP_REQUESTED' && each.swapRequestId != null;
      const covered = asked && filled.has(each.coverRequestId) && !state?.answer;
      const answered = confirming ? answeredPresenceNote(each.presenceStatus) : null;
      const approval = approvalOf(each);
      const decided = approval != null && isDecided(each, approval, newestApproval, applied, filled);
      const canDecide = approval != null && !decided && !state?.answer?.done;
      return {
        id: each.id,
        read: each.read,
        ...notificationCopy(each),
        age: notificationAge(each.createdAt, now),
        ...notificationLook(each.type),
        coverRequestId: asked ? each.coverRequestId! : null,
        canAccept: asked && !covered && !state?.answer?.done,
        swapRequestId: swap ? each.swapRequestId! : null,
        canAcceptSwap: swap && !state?.answer?.done,
        accepting: state?.accepting ?? false,
        slotId: confirming ? each.slotId! : null,
        canConfirm: confirming && answered == null && !state?.answer?.done,
        approval,
        canDecide,
        canApprove: canDecide && !state?.answer?.rejectOnly,
        rejecting: rejecting.has(each.id),
        who: names[each.id] ?? null,
        note: covered ? 'Already covered.' : (state?.answer?.note ?? answered),
      };
    };
    return { fresh: fresh.map(row), earlier: earlier.map(row) };
  });

  // Whenever the list opens or changes: at most 4 notifications show and the rest scroll, and the panel ends above
  // the bottom of the screen wherever it starts (the phone's top bar is taller when it offers to install the app)
  private readonly fitToScreen = afterRenderEffect(() => {
    this.groups();
    const panel = this.panel()?.nativeElement;
    if (!panel) {
      return;
    }
    // Measured from the bell: the overlay may not have placed the panel yet when this runs
    const top = Math.round(this.bellButton().nativeElement.getBoundingClientRect().bottom) + GAP_BELOW_BELL;
    panel.style.maxHeight = `calc(100dvh - ${top}px - ${SCREEN_MARGIN}px)`;

    const list = this.list()?.nativeElement;
    if (!list) {
      return;
    }
    const rows = list.querySelectorAll<HTMLElement>('.rows > li');
    const last = rows[ROWS_SHOWN - 1];
    // No layout (as in unit tests) measures 0: then only the screen limits the list
    list.style.maxHeight =
      rows.length > ROWS_SHOWN && last.offsetHeight > 0
        ? `${last.offsetTop + last.offsetHeight + Number.parseFloat(getComputedStyle(list).paddingBottom)}px`
        : '';
  });

  protected toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    this.newWhenOpened.set(new Set(this.notifications.list().filter((each) => !each.read).map((each) => each.id)));
    this.open.set(true);
  }

  protected close(): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    this.bellButton().nativeElement.focus();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
    }
  }

  // Opening a notification marks it read. A swap opens the request, and extra hours open their page
  // (SCRUM-84); the others have nowhere to go yet.
  protected openItem(item: Row): void {
    if (!item.read) {
      this.notifications.markRead(item.id);
    }
    const found = this.notifications.list().find((each) => each.id === item.id);
    const swapTypes = ['SWAP_REQUESTED', 'SWAP_DECLINED', 'SWAP_REJECTED', 'SWAP_APPROVAL_REQUESTED'];
    if (found && swapTypes.includes(found.type) && found.swapRequestId) {
      this.dialog.open(SwapDialog, scheduleDialogConfig({ kind: 'request', requestId: found.swapRequestId }, 'dialog'));
    }
    if (found?.extraHoursId) {
      this.close();
      void this.router.navigateByUrl('/extra-hours');
    }
  }

  // One tap takes the slot (SCRUM-73): the answer says whether it is theirs, and why not
  protected accept(item: Row): void {
    if (!item.coverRequestId || item.accepting) {
      return;
    }
    this.setCover(item.id, { accepting: true, answer: null });
    if (!item.read) {
      this.notifications.markRead(item.id);
    }
    this.http.post(`/api/v1/cover-requests/${item.coverRequestId}/accept`, null, { observe: 'response' }).subscribe({
      // 202: the corps requires approval, and the acceptance waits for the supervisor (SCRUM-74)
      next: (response) => this.setCover(item.id, { accepting: false, answer: coverAnswer(response.status, response.body) }),
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, { accepting: false, answer: coverAnswer(failure.status, failure.error) }),
    });
  }

  /** The colleague accepts: the two published shifts exchange holders (SCRUM-69). */
  protected acceptSwap(item: Row): void {
    if (!item.swapRequestId || item.accepting) {
      return;
    }
    this.setCover(item.id, { accepting: true, answer: { note: CHECKING_SWAP, done: false } });
    if (!item.read) {
      this.notifications.markRead(item.id);
    }
    acceptSwap(this.http, item.swapRequestId).subscribe({
      next: (swap) => this.setCover(item.id, { accepting: false, answer: swapAnswer(swap) }),
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, {
          accepting: false,
          answer: { note: failure.error?.message ?? "This swap can't be done.", done: true },
        }),
    });
  }

  // Says whether the member comes to the shift (SCRUM-70); "I can't come" frees the slot as in SCRUM-71
  protected confirm(item: Row, decision: PresenceDecision): void {
    if (!item.slotId || item.accepting) {
      return;
    }
    this.setCover(item.id, { accepting: true, answer: null });
    if (!item.read) {
      this.notifications.markRead(item.id);
    }
    this.http.post(`/api/v1/slots/${item.slotId}/presence`, { decision }).subscribe({
      next: () => this.setCover(item.id, { accepting: false, answer: presenceAnswer(decision) }),
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, {
          accepting: false,
          answer:
            failure.status === 403
              ? { note: 'This shift is no longer yours.', done: true }
              : { note: 'Could not send your answer. Try again.', done: false },
        }),
    });
  }

  /** SCRUM-74: Reject opens a required reason before anything is sent. */
  protected startReject(item: Row): void {
    this.rejecting.update((all) => new Set([...all, item.id]));
  }

  protected cancelReject(item: Row): void {
    this.rejecting.update((all) => new Set([...all].filter((id) => id !== item.id)));
    this.emptyReasons.update((all) => new Set([...all].filter((id) => id !== item.id)));
  }

  protected setReason(id: string, text: string): void {
    this.reasons.update((all) => ({ ...all, [id]: text }));
    if (text.trim()) {
      this.emptyReasons.update((all) => new Set([...all].filter((each) => each !== id)));
    }
  }

  protected reasonMissing(id: string): boolean {
    return this.emptyReasons().has(id);
  }

  /** The supervisor approves, or rejects with the reason typed (SCRUM-74). Nothing changes until the answer is 200. */
  protected decide(item: Row, decision: 'approve' | 'reject'): void {
    if (!item.approval || item.accepting) {
      return;
    }
    const reason = (this.reasons()[item.id] ?? '').trim();
    if (decision === 'reject' && !reason) {
      this.emptyReasons.update((all) => new Set([...all, item.id]));
      return;
    }
    this.setCover(item.id, { accepting: true, answer: null });
    if (!item.read) {
      this.notifications.markRead(item.id);
    }
    const path = item.approval.kind === 'swap' ? 'swaps' : 'cover-requests';
    // A cover's rejection names the member it is for, so a late retry cannot reject the next one's acceptance
    const memberId = item.approval.kind === 'cover' ? this.awaitingMembers.get(item.id) : undefined;
    const body = decision === 'reject' ? { reason, ...(memberId ? { memberId } : {}) } : null;
    this.http.post(`/api/v1/${path}/${item.approval.id}/${decision}`, body).subscribe({
      next: () => {
        this.cancelReject(item);
        this.setCover(item.id, { accepting: false, answer: decisionAnswer(decision, 200, null) });
      },
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, { accepting: false, answer: decisionAnswer(decision, failure.status, failure.error) }),
    });
  }

  private setName(id: string, text: string): void {
    this.names.update((all) => ({ ...all, [id]: text }));
  }

  private setCover(id: string, state: CoverState): void {
    this.covers.update((all) => ({ ...all, [id]: state }));
    if (state.answer?.done) {
      this.roster.changed.next(); // Taken, or no longer free: the week on screen loads again (SCRUM-176)
    }
  }

  // Everything moves to "Earlier"; focus goes to the title, as the button it was on goes away
  protected markAllRead(): void {
    this.title()?.nativeElement.focus();
    this.newWhenOpened.set(new Set());
    this.notifications.markAllRead();
  }
}

// An approval can no longer be decided once a newer one was asked for the same request, or the request was applied
function isDecided(
  each: AppNotification,
  approval: { kind: 'swap' | 'cover'; id: string },
  newestApproval: Map<string, AppNotification>,
  applied: Set<string | null | undefined>,
  filled: Set<string | null | undefined>,
): boolean {
  const done = approval.kind === 'swap' ? applied : filled;
  return newestApproval.get(approval.id)?.id !== each.id || done.has(approval.id);
}

// The swap or cover a SWAP_APPROVAL_REQUESTED or COVER_APPROVAL_REQUESTED asks the supervisor to decide (SCRUM-74)
function approvalOf(each: AppNotification): { kind: 'swap' | 'cover'; id: string } | null {
  if (each.type === 'SWAP_APPROVAL_REQUESTED' && each.swapRequestId) {
    return { kind: 'swap', id: each.swapRequestId };
  }
  if (each.type === 'COVER_APPROVAL_REQUESTED' && each.coverRequestId) {
    return { kind: 'cover', id: each.coverRequestId };
  }
  return null;
}
