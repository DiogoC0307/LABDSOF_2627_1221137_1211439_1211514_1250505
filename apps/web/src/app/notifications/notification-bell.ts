import { CdkTrapFocus, FocusMonitor } from '@angular/cdk/a11y';
import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  ConnectedPosition,
  createBlockScrollStrategy,
  createRepositionScrollStrategy,
} from '@angular/cdk/overlay';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { Router } from '@angular/router';
import { Observable, finalize, tap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { DirectAssignDialog } from '../schedule/direct-assign-dialog';
import { Piquete } from '../schedule/piquete';
import { PresenceDecision, askCannotCome } from '../schedule/presence';
import { RosterChanges } from '../schedule/roster-changes';
import { scheduleDialogConfig } from '../schedule/schedule-dialogs';
import { acceptSwap, swapAnswer } from '../schedule/swap-accept';
import { SwapDialog } from '../schedule/swap-dialog';
import { SWAPS } from '../schedule/swap-texts';
import { mondayOfParam, mondayOfWeek, scheduleOn } from '../schedule/week-address';
import { BackSteps } from '../shared/back-steps';
import { pressedByKeyboard } from '../shared/focus';
import { memberName } from '../shared/labels';
import { Text } from '../shared/language';
import { whyNot } from '../shared/load-error';
import { refusalText } from '../shared/refusals';
import { COMMON } from '../shared/texts';
import {
  AskedRequest,
  RequestNow,
  answeredNote,
  approvalOf,
  coverDecisionNote,
  isAnswered,
  onShiftNote,
  requestOf,
  tooLate,
  whoIsIn,
} from './notification-request';
import {
  CoverAnswer,
  answeredPresenceNote,
  coverAnswer,
  decisionAnswer,
  formatShift,
  groupNotifications,
  notificationAge,
  notificationCopy,
  notificationLook,
  presenceAnswer,
  shiftInFull,
} from './notification-text';
import { AppNotification, NotificationService, NotificationType } from './notification.service';
import { BELL, COPY, NOTES } from './texts';

const EXTRA_HOURS_PAGE = '/extra-hours';

// What happened to the member's own shifts: they open the week it is about (SCRUM-221)
const OPENS_ITS_WEEK: ReadonlySet<NotificationType> = new Set([
  'WEEKLY_SCHEDULE_PUBLISHED',
  'ADDED_TO_SHIFT',
  'REMOVED_FROM_SHIFT',
  'SHIFT_TIMES_CHANGED',
  'SHIFT_CANCELLED',
  'COVER_ASSIGNED',
]);

// The list waits this long for what it asks about; then it is shown, as when that can't be read (SCRUM-221)
const WAIT_MS = 6_000;

// How many notifications show in the dropdown before the list scrolls
const ROWS_SHOWN = 4;

// The gap between the bell and the panel, and the space left under the panel above the bottom of the screen
const GAP_BELOW_BELL = 8;
const SCREEN_MARGIN = 16;

// Under the bell, its right edge on the bell's right edge; pushed back on screen when there is no room
const BELOW_RIGHT: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: GAP_BELOW_BELL },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: GAP_BELOW_BELL },
];

// After "Clear" the next notification takes the place of the one that left: a press this soon was still for that one
const SAME_PRESS_MS = 500;

// On a phone the list is the whole screen: the panel places itself, from the corner of the page
const WHOLE_SCREEN: ConnectedPosition[] = [{ originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'top' }];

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
  canSayNotNow: boolean;
  /** Nobody took the place, and this supervisor can assign someone (SCRUM-86). */
  canAssign: boolean;
  swapRequestId: string | null;
  canAcceptSwap: boolean;
  accepting: boolean;
  slotId: string | null;
  canConfirm: boolean;
  /** A swap or cover waiting for this supervisor (SCRUM-74): Approve, or Reject with a reason. */
  approval: AskedRequest | null;
  canApprove: boolean;
  canDecide: boolean;
  rejecting: boolean;
  /** Who leaves and who comes in, once read from the swap or the cover request. */
  who: string | null;
  note: string | null;
  /** Under "Earlier", when the API has no answer to wait for (SCRUM-228). */
  canClear: boolean;
}

// What came of the last "Clear", and how to undo it: the moment it was cleared, and its id when it was only one
interface Cleared {
  text: Text;
  undo: { clearedAt: string; id: string | null } | null;
}

// What happened to Accept on one notification: sent and waiting, or its answer
interface CoverState {
  accepting: boolean;
  /** Written when it is shown, in the language of then. */
  answer: (() => CoverAnswer) | null;
  saidNotNow?: true;
}

/**
 * The bell in the navbar, with how many notifications are unread, and the list of them: those that need an answer
 * first, each with its answers, and the others under "Earlier" (SCRUM-184). A dropdown on a computer; on a phone, the
 * whole screen, and the phone's Back closes it.
 *
 * Opening the list marks nothing read: a member marks one read by opening or answering it, or all with "Mark all as
 * read". One that needed an answer when the list opened stays first while it is open.
 *
 * Those under "Earlier" can be cleared, one or all (SCRUM-228). "Undo" is in the panel and stays until something else is
 * cleared or the list closes: a message over the page would be out of reach of the keyboard, and go away on its own.
 */
@Component({
  selector: 'app-notification-bell',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, MatButton, MatIconButton, MatIcon, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['./notification-bell.css', './notification-list.css'],
  templateUrl: './notification-bell.html',
})
export class NotificationBell {
  protected readonly t = BELL;
  protected readonly common = COMMON;
  protected readonly notifications = inject(NotificationService);
  private readonly dialog = inject(MatDialog);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly roster = inject(RosterChanges);
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView!;
  private readonly focusMonitor = inject(FocusMonitor);
  private readonly byKeyboard = pressedByKeyboard();
  protected readonly skeletons = [0, 1, 2];
  protected readonly open = signal(false);
  // The whole screen or a dropdown, decided when it opens: a phone turned on its side keeps what it had
  protected readonly wholeScreen = signal(false);
  protected readonly positions = computed(() => (this.wholeScreen() ? WHOLE_SCREEN : BELOW_RIGHT));
  protected readonly scrolling = computed(() =>
    this.wholeScreen() ? createBlockScrollStrategy(this.injector) : createRepositionScrollStrategy(this.injector),
  );

  private readonly bellButton = viewChild.required('bellButton', { read: ElementRef<HTMLElement> });
  private readonly title = viewChild('title', { read: ElementRef<HTMLElement> });
  private readonly panel = viewChild<string, ElementRef<HTMLElement>>('panel', { read: ElementRef });
  private readonly list = viewChild<string, ElementRef<HTMLElement>>('list', { read: ElementRef });

  // Those that needed an answer when the list opened, or that the member touched since: they stay first while it is open
  private readonly kept = signal<ReadonlySet<string>>(new Set());

  // What came of the answer to each notification
  private readonly covers = signal<Readonly<Record<string, CoverState>>>({});

  // SCRUM-74: the rows whose Reject is open, the reason typed in each, and those sent empty
  private readonly rejecting = signal<ReadonlySet<string>>(new Set());
  protected readonly reasons = signal<Readonly<Record<string, string>>>({});
  private readonly emptyReasons = signal<ReadonlySet<string>>(new Set());

  protected readonly cleared = signal<Cleared | null>(null);
  protected readonly undoing = signal(false);
  private lastClear = Number.NEGATIVE_INFINITY;

  // The requests to cover that ended, as the API says of one not read yet, or "covered" and "rejected" of any. Kept while
  // the page is open: the API no longer says it once they are read, and the other notification can be cleared (SCRUM-228)
  private readonly endedCovers = linkedSignal<readonly AppNotification[], ReadonlySet<string>>({
    source: this.notifications.list,
    computation: (list, before) => {
      const told = list.filter((each) => each.type === 'COVER_FILLED' || coverDecisionNote(each));
      const over = new Set(told.map((each) => each.coverRequestId));
      const ended = list.filter(
        (each) =>
          each.type === 'COVER_REQUESTED' &&
          each.needsAnswer !== true &&
          ((each.needsAnswer === false && !each.read) || over.has(each.coverRequestId) || before?.value.has(each.id)),
      );
      return new Set(ended.map((each) => each.id));
    },
  });

  // The swap or cover each notification asks about, as it is now, and those already asked for since the list opened
  private readonly requests = signal<Readonly<Record<string, RequestNow>>>({});
  private readonly asked = new Set<string>();

  // Reads each swap or cover once when the list opens, until it is answered: who is in it, and whether it still waits.
  // A cover rejected and accepted again by another member brings a new notification, read again
  private readonly readRequests = effect(() => {
    if (!this.open()) {
      return;
    }
    for (const each of this.notifications.list()) {
      if (requestOf(each) && !this.asked.has(each.id)) {
        this.asked.add(each.id);
        this.readRequest(each);
      }
    }
  });

  // The shifts that the member is on, in each week with a shift they were asked to cover (SCRUM-221): the request does not
  // say that they took it, nor that the supervisor put them there
  private readonly myShifts = signal<Readonly<Record<string, ReadonlySet<string>>>>({});
  private readonly weeksRead = new Map<string, string>(); // With the newest notification about each week when it was read

  // Read before the list opens, so that "Yes, I can" is not there for a moment. Again when it opens, as they may have
  // answered on another device, and when something new is said of that week
  private readonly readMyShifts = effect(() => {
    this.open();
    const list = this.notifications.list(); // The newest come first
    const now = new Date();
    const asked = list.filter((each) => each.type === 'COVER_REQUESTED' && each.shiftId && tooLate(each, now) === null);
    for (const week of new Set(asked.map((each) => each.week))) {
      const newest = list.find((each) => each.week === week)!.id;
      if (this.weeksRead.get(week) !== newest) {
        this.weeksRead.set(week, newest);
        this.readWeek(week);
      }
    }
  });

  // What could not be read since the list opened, by its notification or its week: its answers are offered all the same, and
  // the API says whether they are too late
  private readonly notRead = signal<ReadonlySet<string>>(new Set());

  /**
   * Something asked is not known yet: whether a swap or an approval was answered on another device, or whether the member is on
   * the shift already (SCRUM-221). On a slow network that takes seconds, and the list would ask for an answer it has, and
   * then move: "I'm coming" to where "Accept" was.
   */
  private readonly finding = computed(() => {
    const now = new Date();
    const list = this.notifications.list();
    const known = knownFrom(list, this.myShifts(), this.endedCovers());
    return list.some((each) => {
      if (kindOf(each) === 'cover') {
        return each.shiftId && tooLate(each, now) === null && !this.myShifts()[each.week] && !this.notRead().has(each.week);
      }
      const read = this.requests()[each.id] !== undefined || this.notRead().has(each.id);
      return requestOf(each) !== null && !read && questionOf(each, null, undefined, known, now).open;
    });
  });

  // Once the list is there it stays: what arrives later does not take it away
  private readonly shown = signal(false);
  private readonly showOnce = effect(() => this.shown.set(this.open() && this.view() === 'list'));
  private readonly waitNoLonger = effect((onCleanup) => {
    if (this.open()) {
      const late = setTimeout(() => this.shown.set(true), WAIT_MS);
      onCleanup(() => clearTimeout(late));
    }
  });

  protected readonly badge = computed(() => (this.notifications.unread() > 9 ? '9+' : String(this.notifications.unread())));

  /** With the same number as the badge, "9+" too: who speaks to the app says what they see (WCAG 2.5.3). */
  protected readonly label = computed(() =>
    this.notifications.unread() === 0 ? BELL().title : BELL().unreadCount(this.badge()),
  );

  protected readonly view = computed(() => {
    const empty = this.notifications.list().length === 0;
    const status = this.notifications.status();
    if (empty && status === 'loading') {
      return 'loading';
    }
    if (empty && status === 'error') {
      return 'error';
    }
    if (!this.shown() && this.finding()) {
      return 'loading';
    }
    return empty ? 'empty' : 'list';
  });

  // Worked out again at every check for new notifications (every 30 seconds), so "Just now" does not stay
  protected readonly groups = computed(() => {
    const now = new Date();
    const list = this.notifications.list();
    const known = knownFrom(list, this.myShifts(), this.endedCovers());
    const covers = this.covers();
    const rejecting = this.rejecting();
    const requests = this.requests();
    const kept = this.kept();
    const rows = new Map<string, Row>();
    const toAnswer = new Set<string>();
    for (const each of list) {
      const state = covers[each.id];
      const request = requests[each.id];
      const question = questionOf(each, state?.answer?.() ?? null, request, known, now);
      // A request to cover is only known to be answered by being read: "Not this time" does no more than that
      const waits = question.open && (question.kind !== 'cover' || !each.read);
      const first = waits || (kept.has(each.id) && !question.settled);
      if (first) {
        toAnswer.add(each.id);
      }
      rows.set(each.id, {
        ...rowOf(each, question, state, request),
        age: notificationAge(each.createdAt, now),
        canSayNotNow: question.open && question.kind === 'cover' && first && !state?.saidNotNow,
        canAssign: canAssign(each, known, now) && !state?.answer?.().done,
        rejecting: rejecting.has(each.id),
        canClear: !first && canBeCleared(each, state?.answer?.().done === true),
      });
    }
    const groups = groupNotifications(list, (each) => toAnswer.has(each.id));
    const shown = (each: AppNotification) => rows.get(each.id)!;
    return { toAnswer: groups.toAnswer.map(shown), earlier: groups.earlier.map(shown) };
  });

  protected readonly canClearAll = computed(() => this.groups().earlier.some((each) => each.canClear));

  // Whenever the dropdown opens or changes: at most 4 notifications show and the rest scroll, and the panel ends above
  // the bottom of the screen wherever it starts (the phone's top bar is taller when it offers to install the app)
  private readonly fitToScreen = afterRenderEffect(() => {
    this.groups();
    const panel = this.panel()?.nativeElement;
    if (!panel || this.wholeScreen()) {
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

  // The question or the swap open over the list
  private over: MatDialogRef<unknown> | null = null;
  // On a phone, Back closes what is on top: the question or the swap, then the list
  private readonly steps = new BackSteps(this.window, () => {
    if (this.over) {
      this.over.close();
      this.over = null;
    } else {
      this.closeList();
    }
  });

  constructor() {
    this.destroyRef.onDestroy(() => this.steps.destroy());
  }

  protected toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    // Without matchMedia (tests) it is a computer
    this.wholeScreen.set(this.window.matchMedia?.('(width < 48rem)').matches ?? false);
    for (const each of this.notifications.list()) {
      if (!this.covers()[each.id]?.answer?.().done && !isAnswered(each, this.requests()[each.id])) {
        this.asked.delete(each.id);
      }
    }
    this.weeksRead.clear();
    this.notRead.set(new Set());
    this.kept.set(new Set());
    this.kept.set(new Set(this.groups().toAnswer.map((each) => each.id)));
    this.open.set(true);
    this.updateSteps();
  }

  protected close(): void {
    if (this.open()) {
      this.closeList();
    }
  }

  private closeList(): void {
    this.open.set(false);
    this.cleared.set(null);
    this.lastClear = Number.NEGATIVE_INFINITY;
    this.bellButton().nativeElement.focus();
    this.updateSteps();
  }

  private updateSteps(): void {
    const steps = this.over ? 2 : 1;
    this.steps.set(this.open() && this.wholeScreen() ? steps : 0);
  }

  // Over the whole screen Back is followed here, not by the dialog
  private overConfig(): MatDialogConfig {
    return { closeOnNavigation: !this.wholeScreen() };
  }

  private openedOver<R>(dialog: MatDialogRef<unknown, R>): Observable<R | undefined> {
    this.over = dialog;
    this.updateSteps();
    return dialog.afterClosed().pipe(
      tap(() => {
        this.over = null;
        this.updateSteps();
      }),
      takeUntilDestroyed(this.destroyRef),
    );
  }

  /**
   * Escape is handled here, not by the overlay, which would leave the page before `open` is read again: a list opened
   * at once after it would count as open and not show (SCRUM-184, as in the account menu).
   */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
    }
    // Held down on "Clear", Enter would press the notification that has the focus next
    if (event.key === 'Enter' && event.repeat) {
      event.preventDefault();
    }
  }

  // Opening a notification marks it read. A swap opens the request, extra hours open their page (SCRUM-84) and what
  // happened to the member's shifts opens the week (SCRUM-221); the others have nowhere to go yet.
  protected openItem(item: Row, press: Event): void {
    if (this.isSamePress(press)) {
      return;
    }
    this.markRead(item);
    const found = this.find(item);
    const swapTypes = ['SWAP_REQUESTED', 'SWAP_DECLINED', 'SWAP_REJECTED', 'SWAP_APPROVAL_REQUESTED'];
    if (found && swapTypes.includes(found.type) && found.swapRequestId) {
      const swap = this.dialog.open(SwapDialog, {
        ...scheduleDialogConfig({ kind: 'request', requestId: found.swapRequestId }, 'dialog'),
        ...this.overConfig(),
      });
      this.openedOver(swap).subscribe(() => {
        this.keepFocus(item.id);
        // It may have been answered there
        if (item.canAcceptSwap) {
          this.readRequest(found, true);
        }
      });
    }
    if (found?.extraHoursId) {
      void this.openPage(EXTRA_HOURS_PAGE);
    }
    const monday = found && OPENS_ITS_WEEK.has(found.type) ? mondayOfWeek(found.week) : null;
    if (monday) {
      this.openWeek(monday);
    }
  }

  // On a phone the page takes the place of the list's step; when it is already open, the step is only taken out
  private openPage(address: string): Promise<boolean> {
    const replaceUrl = this.router.url !== address && this.steps.handOver();
    this.close();
    return this.router.navigateByUrl(address, { replaceUrl });
  }

  private openWeek(monday: string): void {
    const onScreen = mondayOfParam(this.router.parseUrl(this.router.url).queryParamMap.get('week'));
    if (onScreen === monday) {
      this.roster.changed.next(); // It may have been loaded before what the notification tells
    }
    // The focus went back to the bell with the list: on to the name of the week, which a screen reader then says
    void this.openPage(scheduleOn(monday)).then(() =>
      afterNextRender(
        () => {
          const week = this.document.querySelector<HTMLElement>('.week-heading');
          if (week) {
            this.focusMonitor.focusVia(week, this.byKeyboard() ? 'keyboard' : 'mouse');
          }
        },
        { injector: this.injector },
      ),
    );
  }

  /** Takes one off the list (SCRUM-228). The focus goes to the next one, or to the one before the last. */
  protected clear(item: Row, press: Event): void {
    if (this.isSamePress(press)) {
      return;
    }
    this.lastClear = press.timeStamp;
    const { earlier } = this.groups();
    const place = earlier.findIndex((each) => each.id === item.id);
    this.send(this.notifications.clear(item.id), item.id);
    this.keepFocus((earlier[place + 1] ?? earlier[place - 1])?.id);
  }

  /** Takes off the list all that need no answer, the older ones that it does not show too. */
  protected clearAll(): void {
    const ids = this.groups().earlier.filter((each) => each.canClear);
    this.send(this.notifications.clearAll(ids.map((each) => each.id)), null);
    this.keepFocus();
  }

  private send(clearing: Observable<string>, id: string | null): void {
    const waiting: Cleared = { text: () => BELL().clearing, undo: null };
    this.cleared.set(waiting);
    clearing.subscribe({
      next: (clearedAt) => {
        // Not once another was cleared, or the list closed: "Undo" is always of the last one
        if (this.cleared() === waiting) {
          this.cleared.set({ text: () => (id ? BELL().oneCleared : BELL().allCleared), undo: { clearedAt, id } });
        }
      },
      error: (failure: HttpErrorResponse) => {
        // It needs an answer after all: the API says so
        const needsAnswer = failure.status === 409;
        const failed = () => `${id ? BELL().oneNotCleared : BELL().allNotCleared} ${whyNot(failure)}`;
        this.cleared.set({ text: needsAnswer ? () => BELL().needsAnswer : failed, undo: null });
      },
    });
  }

  protected undo(): void {
    const undo = this.cleared()?.undo;
    if (!undo || this.undoing()) {
      return;
    }
    this.undoing.set(true);
    this.lastClear = Number.NEGATIVE_INFINITY;
    this.notifications
      .undoClear(undo.clearedAt)
      .pipe(
        finalize(() => this.undoing.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          this.cleared.set({ text: () => BELL().backOnList, undo: null });
          this.keepFocus(undo.id ?? undefined);
        },
        error: (failure: unknown) => this.cleared.set({ text: () => `${BELL().notUndone} ${whyNot(failure)}`, undo }),
      });
  }

  private isSamePress(press: Event): boolean {
    return press.timeStamp - this.lastClear < SAME_PRESS_MS;
  }

  // One tap takes the slot (SCRUM-73): the answer says whether it is theirs, and why not
  protected accept(item: Row): void {
    if (!item.coverRequestId || item.accepting) {
      return;
    }
    this.setCover(item.id, { accepting: true, answer: null });
    this.markRead(item);
    this.http.post(`/api/v1/cover-requests/${item.coverRequestId}/accept`, null, { observe: 'response' }).subscribe({
      // 202: the corps requires approval, and the acceptance waits for the supervisor (SCRUM-74)
      next: (response) => this.setCover(item.id, { accepting: false, answer: () => coverAnswer(response.status, response.body) }),
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, { accepting: false, answer: () => coverAnswer(failure.status, failure.error) }),
    });
  }

  /** "Not this time" only marks the request read: the API has no "no", and the member can still say yes. */
  protected notThisTime(item: Row): void {
    if (item.accepting) {
      return;
    }
    this.markRead(item);
    this.setCover(item.id, {
      accepting: false,
      answer: () => ({ note: NOTES().canStillSayYes, done: false }),
      saidNotNow: true,
    });
  }

  /** The colleague accepts: the two published shifts exchange holders (SCRUM-69). */
  protected acceptSwap(item: Row): void {
    if (!item.swapRequestId || item.accepting) {
      return;
    }
    this.setCover(item.id, { accepting: true, answer: () => ({ note: SWAPS().checking, done: false }) });
    this.markRead(item);
    acceptSwap(this.http, item.swapRequestId).subscribe({
      next: (swap) => this.setCover(item.id, { accepting: false, answer: () => swapAnswer(swap) }),
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, {
          accepting: false,
          answer: () => ({ note: refusalText(failure.error ?? {}) ?? NOTES().swapNotDone, done: true }),
        }),
    });
  }

  /** The colleague says no: nothing changes, and who asked can ask someone else (SCRUM-68). */
  protected declineSwap(item: Row): void {
    if (!item.swapRequestId || item.accepting) {
      return;
    }
    this.setCover(item.id, { accepting: true, answer: null });
    this.markRead(item);
    this.http.post(`/api/v1/swaps/${item.swapRequestId}/decline`, null).subscribe({
      next: () => this.setCover(item.id, { accepting: false, answer: () => ({ note: NOTES().swapDeclined, done: true }) }),
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, {
          accepting: false,
          answer: () => ({
            note: refusalText(failure.error ?? {}) ?? COMMON().couldNotSend,
            done: failure.status === 409,
          }),
        }),
    });
  }

  // Says whether the member comes to the shift (SCRUM-70). "I can't come" asks first (SCRUM-184), as on the shift, and
  // frees the slot as in SCRUM-71
  protected confirm(item: Row, decision: PresenceDecision): void {
    const found = this.find(item);
    if (!found || !item.slotId || item.accepting) {
      return;
    }
    if (decision === 'COMING') {
      this.sendPresence(item, decision);
      return;
    }
    const place = { slotId: item.slotId, shift: () => shiftInFull(found), member: null };
    this.openedOver(askCannotCome(this.dialog, place, this.overConfig())).subscribe((confirmed) => {
      if (confirmed) {
        this.sendPresence(item, decision);
      }
    });
  }

  private sendPresence(item: Row, decision: PresenceDecision): void {
    this.setCover(item.id, { accepting: true, answer: null });
    this.markRead(item);
    this.http.post(`/api/v1/slots/${item.slotId}/presence`, { decision }).subscribe({
      next: () => this.setCover(item.id, { accepting: false, answer: () => presenceAnswer(decision) }),
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, {
          accepting: false,
          answer: () =>
            failure.status === 403
              ? { note: NOTES().notYours, done: true }
              : { note: NOTES().answerNotSent, done: false },
        }),
    });
  }

  /** A place that nobody took (SCRUM-86): the supervisor chooses who gets it. */
  protected assignDirectly(item: Row): void {
    const found = this.find(item)!;
    this.markRead(item);
    const place = () => formatShift(found.role, found.startsAt, found.endsAt);
    const dialog = this.dialog.open(DirectAssignDialog, {
      ...scheduleDialogConfig({ coverRequestId: found.coverRequestId!, place }, 'dialog'),
      ...this.overConfig(),
    });
    const { outcome } = dialog.componentInstance;
    this.openedOver(dialog).subscribe(() => {
      const note = outcome();
      if (note) {
        this.setCover(item.id, { accepting: false, answer: () => ({ note: note(), done: true }) });
      }
    });
  }

  /** SCRUM-74: Reject opens a required reason before anything is sent. */
  protected startReject(item: Row): void {
    if (item.accepting) {
      return;
    }
    this.rejecting.update((all) => new Set([...all, item.id]));
    this.keepFocus(item.id, 'textarea');
  }

  protected cancelReject(item: Row): void {
    this.keepFocus(item.id, '.reject');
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
    this.markRead(item);
    const { kind, id } = item.approval;
    const path = kind === 'swap' ? 'swaps' : 'cover-requests';
    // A cover's rejection names the member it is for, so a late retry cannot reject the next one's acceptance
    const request = this.requests()[item.id];
    const memberId = request && 'awaitingMemberId' in request ? request.awaitingMemberId : null;
    const body = decision === 'reject' ? { reason, ...(memberId ? { memberId } : {}) } : null;
    this.http.post(`/api/v1/${path}/${id}/${decision}`, body).subscribe({
      next: () => {
        this.cancelReject(item);
        this.setCover(item.id, { accepting: false, answer: () => decisionAnswer(decision, 200, null) });
      },
      error: (failure: HttpErrorResponse) =>
        this.setCover(item.id, {
          accepting: false,
          answer: () => decisionAnswer(decision, failure.status, failure.error, kind),
        }),
    });
  }

  // The swap or cover of a notification, as it is now. A read that fails is tried again when the list opens again
  private readRequest(each: AppNotification, afterDialog = false): void {
    const { kind, id } = requestOf(each)!;
    this.http.get<RequestNow>(`/api/v1/${kind === 'swap' ? 'swaps' : 'cover-requests'}/${id}`).subscribe({
      next: (request) => {
        this.requests.update((all) => ({ ...all, [each.id]: request }));
        if (afterDialog && isAnswered(each, request)) {
          this.setCover(each.id, { accepting: false, answer: () => ({ note: answeredNote(each, request), done: true }) });
        }
      },
      error: () => {
        this.asked.delete(each.id);
        this.notRead.update((all) => new Set([...all, each.id]));
      },
    });
  }

  // When it can't be read, "Yes, I can" stays: the API says whether they can take the shift
  private readWeek(week: string): void {
    this.http.get<Piquete[]>('/api/v1/piquetes', { params: { week } }).subscribe({
      next: (shifts) => {
        const me = this.auth.session()?.memberId;
        const mine = shifts.filter(({ slots }) => slots.some((slot) => slot.memberId && slot.memberId === me));
        // With the list open, the answer that has the focus may go away
        const focused = this.panel()?.nativeElement.querySelector<HTMLElement>('li:focus-within [data-notification]');
        this.myShifts.update((all) => ({ ...all, [week]: new Set(mine.map((shift) => shift.id)) }));
        if (focused) {
          this.keepFocus(focused.dataset['notification']!);
        }
      },
      error: () => {
        this.weeksRead.delete(week);
        this.notRead.update((all) => new Set([...all, week]));
      },
    });
  }

  private find(item: Row): AppNotification | undefined {
    return this.notifications.list().find((each) => each.id === item.id);
  }

  private markRead(item: Row): void {
    this.kept.update((all) => (this.isFirst(item) ? new Set([...all, item.id]) : all));
    if (!item.read) {
      this.notifications.markRead(item.id);
    }
  }

  private isFirst(item: Row): boolean {
    return this.groups().toAnswer.some((each) => each.id === item.id);
  }

  private setCover(id: string, state: CoverState): void {
    this.covers.update((all) => ({ ...all, [id]: state }));
    this.keepFocus(id);
    if (state.answer?.().done) {
      this.roster.changed.next(); // Taken, or no longer free: the week on screen loads again (SCRUM-176)
    }
  }

  // The button pressed is gone: the focus goes to what took its place, or to its notification, or to the title when that
  // is gone too, and not out of the list
  private keepFocus(id?: string, next?: string): void {
    afterNextRender(
      () => {
        const panel = this.panel()?.nativeElement;
        if (panel && this.dialog.openDialogs.length === 0 && !panel.contains(panel.ownerDocument.activeElement)) {
          const row = panel.querySelector<HTMLElement>(`[data-notification="${id}"]`);
          const keyboard = this.byKeyboard();
          const control = next ? row?.parentElement?.querySelector<HTMLElement>(next) : null;
          // With a finger, the box of the reason would open the keyboard of the phone
          const target = control && (keyboard || !control.matches('textarea')) ? control : (row ?? this.title()?.nativeElement);
          if (target) {
            const preventScroll = !keyboard && next !== undefined; // What was pressed is on the screen already
            this.focusMonitor.focusVia(target, keyboard ? 'keyboard' : 'mouse', { preventScroll }); // No ring with a finger
          }
        }
      },
      { injector: this.injector },
    );
  }

  // "Try again" goes away while the notifications load
  protected retry(): void {
    this.title()?.nativeElement.focus();
    this.notifications.retry();
  }

  // The requests to cover move to "Earlier"; focus goes to the title, as the button it was on goes away
  protected markAllRead(): void {
    this.title()?.nativeElement.focus();
    this.kept.set(new Set());
    this.notifications.markAllRead();
  }
}

// What the API said that needs no answer. A request to cover that was read since then, or one just answered here, needs
// none either, and the API says so at the next check
function canBeCleared(each: AppNotification, answered: boolean): boolean {
  return each.needsAnswer === false || (each.needsAnswer === true && (answered || (each.type === 'COVER_REQUESTED' && each.read)));
}

// What the whole list says of the requests that its notifications ask about
interface Known {
  onShift: ReadonlyMap<string, string>; // What to say of a request to cover a shift that the member is on now, by its id
  filled: ReadonlySet<string | null | undefined>; // The covers that someone took
  ended: ReadonlySet<string>; // The requests to cover, by their id, that no longer wait for anyone
  applied: ReadonlySet<string | null | undefined>; // The swaps that were done
  coverDecisions: ReadonlyMap<string | null | undefined, string | null>; // What the supervisor said to who accepted a cover
  newestApproval: ReadonlyMap<string, AppNotification>; // The last approval asked for each request (SCRUM-74)
}

function knownFrom(
  list: readonly AppNotification[],
  myShifts: Readonly<Record<string, ReadonlySet<string>>>,
  ended: ReadonlySet<string>,
): Known {
  const newestApproval = new Map<string, AppNotification>();
  for (const each of list) {
    const approval = approvalOf(each);
    const seen = approval ? newestApproval.get(approval.id) : undefined;
    if (approval && (!seen || Date.parse(each.createdAt) > Date.parse(seen.createdAt))) {
      newestApproval.set(approval.id, each);
    }
  }
  const mine = list.filter((each) => kindOf(each) === 'cover' && each.shiftId && myShifts[each.week]?.has(each.shiftId));
  return {
    onShift: new Map(mine.map((each) => [each.id, onShiftNote(each, list)])),
    filled: new Set(list.filter((each) => each.type === 'COVER_FILLED').map((each) => each.coverRequestId)),
    ended,
    applied: new Set(list.filter((each) => each.type === 'SWAP_APPLIED').map((each) => each.swapRequestId)),
    coverDecisions: new Map(list.filter(coverDecisionNote).map((each) => [each.coverRequestId, coverDecisionNote(each)])),
    newestApproval,
  };
}

// A place that nobody took, until someone does or its shift starts (SCRUM-86)
function canAssign(each: AppNotification, known: Known, now: Date): boolean {
  return (
    each.type === 'COVER_ESCALATED' && !known.filled.has(each.coverRequestId) && tooLate(each, now) === null
  );
}

// What a notification asks the member, and what became of it
interface Question {
  kind: 'cover' | 'swap' | 'presence' | 'approval' | null;
  /** It still waits for an answer, and it can be answered. */
  open: boolean;
  /** It does not stay first while the list is open: it was answered elsewhere, or decided, or it is too late. */
  settled: boolean;
  note: string | null;
}

function kindOf(each: AppNotification): Question['kind'] {
  if (each.type === 'COVER_REQUESTED' && each.coverRequestId != null) {
    return 'cover';
  }
  if (each.type === 'SWAP_REQUESTED' && each.swapRequestId != null) {
    return 'swap';
  }
  if (each.type === 'SHIFT_CONFIRMATION_REQUESTED' && each.slotId != null) {
    return 'presence';
  }
  return approvalOf(each) ? 'approval' : null;
}

function questionOf(
  each: AppNotification,
  answer: CoverAnswer | null,
  request: RequestNow | undefined,
  known: Known,
  now: Date,
): Question {
  const kind = kindOf(each);
  // They are on the shift already, until it starts: said before anything else, a supervisor's own "covered" included
  const onShift = (tooLate(each, now) === null && known.onShift.get(each.id)) || null;
  const decision = kind === 'cover' ? (known.coverDecisions.get(each.coverRequestId) ?? null) : null;
  // A request whose shift is covered can no longer be accepted. "Covered" may have been cleared from the list, or never
  // said: then only the API knows that the request ended (SCRUM-228)
  const closed = kind === 'cover' && !onShift && !decision && !answer;
  const covered = closed && known.filled.has(each.coverRequestId);
  const ended = closed && !covered && known.ended.has(each.id) && tooLate(each, now) === null;
  const endedNote = ended ? NOTES().coverNotOpen : null;
  // Answered before the list opened, or on another device
  const elsewhere = !answer?.done && isAnswered(each, request);
  const over = [onShift, answer?.done, decision, covered, ended, isOver(kind, each, known, elsewhere)].some(Boolean);
  const late = over ? null : tooLate(each, now);
  const answered = elsewhere ? request : undefined;
  return {
    kind,
    open: !over && late === null,
    settled: elsewhere || (onShift !== null && !answer?.done) || decision !== null || late !== null,
    note: covered ? NOTES().alreadyCovered : noteOf(each, answered, onShift ?? decision ?? late ?? endedNote ?? answer?.note),
  };
}

// Nothing is asked, the member answered, or the swap or the approval was answered elsewhere, done or asked again
function isOver(kind: Question['kind'], each: AppNotification, known: Known, elsewhere: boolean): boolean {
  switch (kind) {
    case 'cover':
      return false;
    case 'swap':
      return elsewhere || known.applied.has(each.swapRequestId);
    case 'presence':
      return answeredPresenceNote(each.presenceStatus) !== null;
    case 'approval':
      return elsewhere || isDecided(each, approvalOf(each)!, known);
    default:
      return true;
  }
}

// An approval can no longer be decided once a newer one was asked for the same request, or the request was applied
function isDecided(each: AppNotification, approval: AskedRequest, known: Known): boolean {
  const done = approval.kind === 'swap' ? known.applied : known.filled;
  return known.newestApproval.get(approval.id)?.id !== each.id || done.has(approval.id);
}

// Under the notification: what came of a request answered elsewhere, or what is known here, or the member's answer
function noteOf(each: AppNotification, answered: RequestNow | undefined, here: string | null | undefined): string | null {
  if (answered) {
    return answeredNote(each, answered);
  }
  return here ?? (kindOf(each) === 'presence' ? answeredPresenceNote(each.presenceStatus) : null);
}

function rowOf(
  each: AppNotification,
  { kind, open, note }: Question,
  state: CoverState | undefined,
  request: RequestNow | undefined,
): Omit<Row, 'age' | 'canSayNotNow' | 'canAssign' | 'rejecting' | 'canClear'> {
  const approval = approvalOf(each);
  const { title, detail } = notificationCopy(each);
  const canDecide = open && kind === 'approval';
  return {
    id: each.id,
    read: each.read,
    title: kind === 'swap' && request && 'requesterName' in request ? COPY().swapWith(memberName(request.requesterName)) : title,
    detail,
    ...notificationLook(each.type),
    coverRequestId: kind === 'cover' ? each.coverRequestId! : null,
    canAccept: open && kind === 'cover',
    swapRequestId: kind === 'swap' ? each.swapRequestId! : null,
    canAcceptSwap: open && kind === 'swap',
    accepting: state?.accepting ?? false,
    slotId: kind === 'presence' ? each.slotId! : null,
    canConfirm: open && kind === 'presence',
    approval,
    canDecide,
    canApprove: canDecide && !state?.answer?.().rejectOnly,
    who: approval && request ? whoIsIn(request) : null,
    note,
  };
}
