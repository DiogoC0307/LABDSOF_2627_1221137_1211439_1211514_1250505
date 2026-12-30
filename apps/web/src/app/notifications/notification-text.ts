import { addDays, longDay, longWeekday, mondayOfIsoWeek, todayInLisbon } from '../schedule/iso-week';
import { ROLE_LABELS } from '../schedule/piquete';
import { lisbonTime } from '../schedule/shift-time';
import { weekRange } from '../schedule/week-label';
import { capitalized, dateFormat } from '../shared/dates';
import { RefusedBody, refusalText } from '../shared/refusals';
import { COMMON } from '../shared/texts';
import { AppNotification, NotificationType } from './notification.service';
import { COPY, NOTES } from './texts';

/** What a notification says: a short title and one line of detail. */
export interface NotificationCopy {
  title: string;
  detail: string;
}

/** How a notification looks in the list: its icon and the colour family of the icon circle. */
export interface NotificationLook {
  icon: string;
  kind: 'published' | 'changed' | 'assigned' | 'removed' | 'cancelled';
}

const SHORT_DAY = dateFormat({ timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const SHORT_DAY_WITH_YEAR = dateFormat({
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const MONTH = dateFormat({ timeZone: 'UTC', month: 'long' });

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

const LOOKS: Record<NotificationType, NotificationLook> = {
  WEEKLY_SCHEDULE_PUBLISHED: { icon: 'event_available', kind: 'published' },
  SHIFT_TIMES_CHANGED: { icon: 'schedule', kind: 'changed' },
  ADDED_TO_SHIFT: { icon: 'person_add', kind: 'assigned' },
  REMOVED_FROM_SHIFT: { icon: 'person_remove', kind: 'removed' },
  SHIFT_CANCELLED: { icon: 'event_busy', kind: 'cancelled' },
  SLOT_OPENED: { icon: 'person_off', kind: 'removed' },
  COVER_REQUESTED: { icon: 'front_hand', kind: 'assigned' },
  COVER_ESCALATED: { icon: 'warning', kind: 'cancelled' },
  COVER_FILLED: { icon: 'event_available', kind: 'assigned' },
  SHIFT_CONFIRMATION_REQUESTED: { icon: 'help', kind: 'changed' },
  SHIFT_CONFIRMATION_EXPIRED: { icon: 'event_busy', kind: 'changed' },
  SWAP_REQUESTED: { icon: 'swap_horiz', kind: 'changed' },
  SWAP_DECLINED: { icon: 'swap_horiz', kind: 'removed' },
  SWAP_APPLIED: { icon: 'swap_horiz', kind: 'assigned' },
  SWAP_APPROVAL_REQUESTED: { icon: 'approval', kind: 'changed' },
  SWAP_REJECTED: { icon: 'block', kind: 'removed' },
  COVER_APPROVAL_REQUESTED: { icon: 'approval', kind: 'changed' },
  COVER_APPROVED: { icon: 'event_available', kind: 'assigned' },
  COVER_REJECTED: { icon: 'block', kind: 'removed' },
  COVER_ASSIGNED: { icon: 'person_add', kind: 'assigned' },
  EXTRA_HOURS_REQUESTED: { icon: 'approval', kind: 'changed' },
  EXTRA_HOURS_CONTESTED: { icon: 'approval', kind: 'changed' },
  EXTRA_HOURS_APPROVED: { icon: 'event_available', kind: 'assigned' },
  EXTRA_HOURS_REJECTED: { icon: 'block', kind: 'removed' },
  EXTRA_HOURS_REJECTED_AGAIN: { icon: 'block', kind: 'removed' },
  COVER_OVERLOAD: { icon: 'warning', kind: 'changed' },
};

/**
 * A notification's title and detail
 *
 * "Schedule published" / "30 Nov – 6 Dec 2026 is ready. You are on 3 shifts."
 * "Your shift changed" / "Thu 3 Dec is now 08:00 – 20:00 (was 08:00 – 16:00)."
 * "You were assigned to a shift" / "Sat 5 Dec, 20:00 – 24:00"
 * "Can you cover a shift?" / "Driver, Sat 5 Dec, 20:00 – 08:00 (next day)"
 */
export function notificationCopy(notification: AppNotification): NotificationCopy {
  const { title, detail } = copyOf(notification);
  return { title, detail: capitalized(detail) }; // One that starts with the day, in Portuguese
}

function copyOf(notification: AppNotification): NotificationCopy {
  const copy = COPY();
  switch (notification.type) {
    case 'WEEKLY_SCHEDULE_PUBLISHED': {
      const range = weekRange(mondayOfIsoWeek(notification.week));
      const count = notification.shiftCount;
      return { title: copy.published, detail: count == null ? copy.ready(range) : copy.readyWithShifts(range, count) };
    }
    case 'SHIFT_TIMES_CHANGED':
      return {
        title: copy.timesChanged,
        detail: copy.timesNow(
          dayOf(notification.startsAt),
          times(notification.startsAt, notification.endsAt),
          times(notification.previousStartsAt, notification.previousEndsAt),
        ),
      };
    case 'ADDED_TO_SHIFT':
      return { title: copy.added, detail: shiftWords(notification) };
    case 'REMOVED_FROM_SHIFT':
      return { title: copy.removed, detail: shiftWords(notification) };
    case 'SHIFT_CANCELLED':
      return { title: copy.cancelled, detail: shiftWords(notification) };
    case 'COVER_REQUESTED':
      return { title: copy.coverRequested, detail: slotWords(notification) };
    case 'SLOT_OPENED':
      // Never that others were asked: when nobody has the function, or the rules refuse everyone, nobody is (SCRUM-221)
      return {
        title: copy.placeOpen,
        detail: (notification.reason === 'NO_ANSWER' ? copy.didNotConfirm : copy.cannotCome)(slotWords(notification)),
      };
    case 'COVER_FILLED':
      return { title: copy.covered, detail: `${slotWords(notification)}.` };
    case 'SHIFT_CONFIRMATION_REQUESTED':
      return {
        title: copy.confirmShift(whenWords(notification)),
        detail: copy.areYouComing(shiftWords(notification)),
      };
    case 'SHIFT_CONFIRMATION_EXPIRED':
      return { title: copy.notConfirmed, detail: copy.placeOpened(shiftWords(notification)) };
    case 'COVER_ESCALATED':
      return notification.reason === 'NO_ACCEPTANCE'
        ? { title: copy.nobodyYet, detail: copy.nobodyAccepted(slotWords(notification)) }
        : { title: copy.nobodyCan, detail: copy.nobodyFree(slotWords(notification)) };
    case 'SWAP_REQUESTED':
      return { title: copy.swapRequested, detail: copy.giveAndTake(otherShift(notification), firstShift(notification)) };
    case 'SWAP_DECLINED': {
      const shifts = copy.yoursAndTheirs(firstShift(notification), otherShift(notification));
      // With a note, the colleague accepted and the rules refused it (SCRUM-219): nobody declined
      return notification.note
        ? { title: copy.swapNotDone, detail: `${shifts} ${copy.oneCannotTake}` }
        : { title: copy.swapDeclined, detail: shifts };
    }
    case 'SWAP_APPLIED':
      return { title: copy.swapDone, detail: bothShifts(notification) };
    case 'SWAP_APPROVAL_REQUESTED':
      return { title: copy.approveSwap, detail: `${bothShifts(notification)} ${copy.bothPassed}` };
    case 'SWAP_REJECTED':
      // A published week changed one of them (SCRUM-206): nobody rejected it
      return notification.reason === 'SHIFT_CHANGED'
        ? { title: copy.swapNotDone, detail: `${bothShifts(notification)} ${copy.shiftChanged}` }
        : {
            title: copy.swapRejected,
            detail: `${bothShifts(notification)} ${copy.rejected(notification.note ?? copy.noReason)}`,
          };
    case 'COVER_APPROVAL_REQUESTED':
      return { title: copy.approveCover, detail: copy.memberPassed(slotWords(notification)) };
    case 'COVER_APPROVED':
      return { title: copy.coverApproved, detail: copy.youCover(slotWords(notification)) };
    case 'COVER_REJECTED':
      return {
        title: copy.coverRejected,
        detail: `${slotWords(notification)}. ${copy.rejected(notification.note ?? copy.noReason)}`,
      };
    case 'COVER_ASSIGNED':
      return {
        title: copy.added,
        detail: copy.assignedDirectly(slotWords(notification), notification.note ?? copy.noReason),
      };
    case 'EXTRA_HOURS_REQUESTED':
      return { title: copy.extraHoursToApprove, detail: copy.openToDecide(shiftWords(notification)) };
    case 'EXTRA_HOURS_CONTESTED':
      return { title: copy.extraHoursContested, detail: copy.openToDecideAgain(shiftWords(notification)) };
    case 'EXTRA_HOURS_APPROVED':
      return { title: copy.extraHoursApproved, detail: shiftWords(notification) };
    case 'EXTRA_HOURS_REJECTED':
      return {
        title: copy.extraHoursRejected,
        detail: `${shiftWords(notification)}. ${copy.rejected(sentence(notification.note))} ${copy.openToContest}`,
      };
    case 'EXTRA_HOURS_REJECTED_AGAIN':
      return {
        title: copy.extraHoursRejectedAgain,
        detail: `${shiftWords(notification)}. ${copy.rejected(sentence(notification.note))} ${copy.final}`,
      };
    // SCRUM-83: to the supervisor only; it names only that member
    case 'COVER_OVERLOAD':
      return { title: copy.overloadTitle, detail: overloadWords(notification) };
  }
}

// A warning from before SCRUM-199 has only its English sentence
function overloadWords({ overload, note }: AppNotification): string {
  if (!overload) {
    return note ?? COPY().overloadUnknown;
  }
  const month = MONTH(utcDate(`${overload.month}-01`));
  return COPY().overload(overload.memberName, overload.covers, month, overload.multiple, overload.average);
}

/** What someone wrote, before another sentence: with a full stop only when it has no end of its own (SCRUM-182). */
function sentence(note?: string | null): string {
  const text = (note ?? COPY().noReason).trim();
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

/** What the member sees under a shift confirmation after answering it (SCRUM-70). */
export function presenceAnswer(decision: 'COMING' | 'CANNOT_COME'): CoverAnswer {
  return { note: answeredPresenceNote(decision) ?? '', done: true };
}

/** The note under a confirmation that was already answered, including one read back after a refresh. */
export function answeredPresenceNote(status: string | null | undefined): string | null {
  if (status === 'COMING') {
    return NOTES().thanksComing;
  }
  if (status === 'CANNOT_COME') {
    return NOTES().thanksCannotCome;
  }
  if (status === 'NO_ANSWER') {
    return NOTES().noAnswerInTime;
  }
  return null;
}

// The body of a refused answer (409). Of a cover (CoverRefusal), a code, or only why when the rules do not let the member
// have it; of a swap, why and the code in errors
interface Refusal extends RefusedBody {
  code?: string;
  reason?: string | null;
  errors?: { code?: string }[];
}

/**
 * When the rules do not let the member have a cover (SCRUM-204): they are being checked again with the shifts they have
 * now, or why, after `cannot`. Null when the answer says something else.
 */
function rulesAnswer(
  status: number,
  refusal: Refusal,
  { checking, cannot }: { checking: string; cannot: string },
  refused: Omit<CoverAnswer, 'note'>,
): CoverAnswer | null {
  const why = status === 409 && !refusal.code && !refusal.errors ? refusalText(refusal) : null;
  if (!why) {
    return null;
  }
  return refusal.refusalDetail?.code === 'check_pending'
    ? { note: checking, done: false }
    : { note: `${cannot} ${why}`, ...refused };
}

/**
 * The answer to the supervisor's Approve or Reject (SCRUM-74): 200 decided; 409 already decided or no longer valid,
 * with the reason when the API gives one; anything else can be tried again.
 */
export function decisionAnswer(
  decision: 'approve' | 'reject',
  status: number,
  body: unknown,
  kind: 'swap' | 'cover' = 'cover',
): CoverAnswer {
  const notes = NOTES();
  if (status === 200) {
    return { note: decision === 'approve' ? notes.approved : notes.rejected, done: true };
  }
  const refusal = (body ?? {}) as Refusal;
  // Of a swap, both members are checked (SCRUM-229)
  const checking = kind === 'swap' ? notes.checkingBoth : notes.checkingTheirs;
  const rules = rulesAnswer(status, refusal, { checking, cannot: notes.cannotApprove }, { done: false, rejectOnly: true });
  if (rules) {
    return rules;
  }
  // Still waiting, but it can't be approved: the supervisor can still reject it
  if (status === 409 && refusal.code === 'no_longer_eligible') {
    return { note: notes.memberNotFree, done: false, rejectOnly: true };
  }
  if (status === 409 && refusal.errors?.[0]?.code === 'not_eligible') {
    return { note: refusalText(refusal) ?? notes.checkNotValid, done: false, rejectOnly: true };
  }
  if (status === 409 && (refusal.errors || refusal.code === 'not_awaiting' || refusal.code === 'closed')) {
    return { note: refusalText(refusal) ?? notes.notWaiting, done: true };
  }
  if (status === 403) {
    return { note: notes.mayNotApprove, done: true };
  }
  return { note: COMMON().couldNotSend, done: false };
}

/** What the member sees under a request to cover, after tapping Accept; done: the request can no longer be taken. */
export interface CoverAnswer {
  note: string;
  done: boolean;
  /** SCRUM-74: the supervisor's Approve was refused, but the request still waits, so Reject stays. */
  rejectOnly?: boolean;
}

/**
 * The answer to Accept (SCRUM-73), from its status and body: 200 the slot is theirs; 409 with a code and a reason
 * (UC03 step 3b), or with why the rules refuse the member (SCRUM-204); anything else can be tried again.
 */
export function coverAnswer(status: number, body: unknown): CoverAnswer {
  const notes = NOTES();
  if (status === 200) {
    return { note: notes.covering, done: true };
  }
  if (status === 202) {
    return { note: notes.waitingForSupervisor, done: true };
  }
  const refusal = (body ?? {}) as Refusal;
  const rules = rulesAnswer(status, refusal, { checking: notes.checkingYours, cannot: notes.cannotTake }, { done: true });
  if (rules) {
    return rules;
  }
  if (status === 409 && refusal.code === 'awaiting_approval') {
    return { note: notes.anotherWaits, done: true };
  }
  if (status === 409 && refusal.code === 'already_filled') {
    return { note: notes.coveredFirst, done: true };
  }
  if (status === 409 && refusal.code === 'closed') {
    return { note: notes.alreadyStarted, done: true };
  }
  if (status === 409 && refusal.code === 'no_longer_eligible') {
    return { note: noLongerFree(refusal.reason), done: true };
  }
  if (status === 404) {
    return { note: notes.coverNotOpen, done: true };
  }
  return { note: notes.notAccepted, done: false };
}

function noLongerFree(reason?: string | null): string {
  if (reason === 'REJECTED') {
    return NOTES().yourAnswerRejected;
  }
  return reason === 'ON_DUTY' ? NOTES().onAnotherShift : NOTES().unavailable;
}

/** The icon and colours of a notification's type. */
export function notificationLook(type: NotificationType): NotificationLook {
  return LOOKS[type];
}

/**
 * How long ago a notification arrived, on the Lisbon calendar
 *
 * "Just now", "10 minutes ago", "2 hours ago" (today), "Yesterday", "Monday" (within 7 days), "Sun 22 Nov", and
 * "Mon 22 Dec 2025" for another year.
 */
export function notificationAge(createdAt: string, now: Date): string {
  const ago = now.getTime() - new Date(createdAt).getTime();
  if (ago < MINUTE_MS) {
    return COPY().justNow;
  }
  if (ago < HOUR_MS) {
    return COPY().minutesAgo(Math.floor(ago / MINUTE_MS));
  }

  const today = todayInLisbon(now);
  const day = lisbonTime(createdAt).date;
  if (day === today) {
    return COPY().hoursAgo(Math.floor(ago / HOUR_MS));
  }
  if (day === addDays(today, -1)) {
    return COPY().yesterday;
  }
  if (day >= addDays(today, -6)) {
    return capitalized(longWeekday(day));
  }
  const format = day.slice(0, 4) === today.slice(0, 4) ? SHORT_DAY : SHORT_DAY_WITH_YEAR;
  return capitalized(format(utcDate(day)));
}

/** Splits the notifications into those that need an answer and the others, each newest first (SCRUM-184, AC4). */
export function groupNotifications<T extends Pick<AppNotification, 'createdAt'>>(
  list: readonly T[],
  needsAnswer: (each: T) => boolean,
): { toAnswer: T[]; earlier: T[] } {
  const newestFirst = [...list].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { toAnswer: newestFirst.filter(needsAnswer), earlier: newestFirst.filter((each) => !needsAnswer(each)) };
}

// "tomorrow at 20:00": the shift's day against the day the question was sent, on the Lisbon calendar
function whenWords(notification: AppNotification): string {
  if (!notification.startsAt) {
    return '';
  }
  const start = lisbonTime(notification.startsAt);
  const sent = lisbonTime(notification.createdAt).date;
  const { today, tomorrow, onDay, atTime } = COPY();
  const other = start.date === addDays(sent, 1) ? tomorrow : onDay(dayOf(notification.startsAt));
  return atTime(start.date === sent ? today : other, start.time);
}

// "Driver, Sat 5 Dec, 20:00 – 08:00 (next day)": a shift and its function, on the Lisbon clock
export function formatShift(role: string | null | undefined, startsAt?: string | null, endsAt?: string | null): string {
  const label = (ROLE_LABELS() as Partial<Record<string, string>>)[role ?? ''] ?? COPY().shift;
  return `${label}, ${dayOf(startsAt)}, ${times(startsAt, endsAt)}`;
}

/** "Saturday 5 December, 20:00 – 24:00": the shift in full, for the question before "I can't come". */
export function shiftInFull(notification: AppNotification): string {
  const day = notification.startsAt ? capitalized(longDay(lisbonTime(notification.startsAt).date)) : COPY().someDay;
  return `${day}, ${times(notification.startsAt, notification.endsAt)}`;
}

// The two shifts of a swap: the one of who asked, and the colleague's
function firstShift({ role, startsAt, endsAt }: AppNotification): string {
  return formatShift(role, startsAt, endsAt);
}

function otherShift({ counterpartRole, previousStartsAt, previousEndsAt }: AppNotification): string {
  return formatShift(counterpartRole, previousStartsAt, previousEndsAt);
}

function bothShifts(notification: AppNotification): string {
  return COPY().both(firstShift(notification), otherShift(notification));
}

// "Sat 5 Dec, 20:00 – 24:00"
function shiftWords(notification: AppNotification): string {
  return `${dayOf(notification.startsAt)}, ${times(notification.startsAt, notification.endsAt)}`;
}

// "Driver, Sat 5 Dec, 20:00 – 08:00 (next day)": the open slot's function and its shift
function slotWords(notification: AppNotification): string {
  if (!notification.role) {
    return `${COPY().place}, ${shiftWords(notification)}`;
  }
  return formatShift(notification.role, notification.startsAt, notification.endsAt);
}

// "Thu 3 Dec", the day the shift starts on the Lisbon clock
function dayOf(instant?: string | null): string {
  return instant ? SHORT_DAY(utcDate(lisbonTime(instant).date)) : COPY().someDay;
}

// "08:00 – 20:00"; an end at midnight is "24:00", and an end later the next day says so
function times(startsAt?: string | null, endsAt?: string | null): string {
  if (!startsAt || !endsAt) {
    return COPY().noTimes;
  }
  const start = lisbonTime(startsAt);
  const end = lisbonTime(endsAt);
  if (end.date === addDays(start.date, 1)) {
    return end.time === '00:00' ? `${start.time} – 24:00` : `${start.time} – ${end.time}${COMMON().nextDay}`;
  }
  return `${start.time} – ${end.time}`;
}

// "YYYY-MM-DD" as a date at midnight UTC, for the formats above
function utcDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}
