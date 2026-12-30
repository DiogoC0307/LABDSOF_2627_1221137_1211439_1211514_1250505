import { addDays, longDay, mondayOfIsoWeek, todayInLisbon } from '../schedule/iso-week';
import { ROLE_LABELS } from '../schedule/piquete';
import { lisbonTime } from '../schedule/shift-time';
import { weekRange } from '../schedule/week-label';
import { AppNotification, NotificationType } from './notification.service';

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

const SHORT_DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const SHORT_DAY_WITH_YEAR = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' });

// Also read days later, when the place may be covered
const LOOKING = 'Escala started looking for someone to cover it.';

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
  switch (notification.type) {
    case 'WEEKLY_SCHEDULE_PUBLISHED': {
      const range = weekRange(mondayOfIsoWeek(notification.week));
      const count = notification.shiftCount;
      if (count == null) {
        return { title: 'Schedule published', detail: `${range} is ready.` };
      }
      const shifts = count === 1 ? 'shift' : 'shifts';
      return { title: 'Schedule published', detail: `${range} is ready. You are on ${count} ${shifts}.` };
    }
    case 'SHIFT_TIMES_CHANGED':
      return {
        title: 'Your shift changed',
        detail: `${dayOf(notification.startsAt)} is now ${times(notification.startsAt, notification.endsAt)} (was ${times(
          notification.previousStartsAt,
          notification.previousEndsAt,
        )}).`,
      };
    case 'ADDED_TO_SHIFT':
      return { title: 'You were assigned to a shift', detail: shiftWords(notification) };
    case 'REMOVED_FROM_SHIFT':
      return { title: 'You were taken off a shift', detail: shiftWords(notification) };
    case 'SHIFT_CANCELLED':
      return { title: 'Your shift was cancelled', detail: shiftWords(notification) };
    case 'COVER_REQUESTED':
      return { title: 'Can you cover a shift?', detail: slotWords(notification) };
    case 'SLOT_OPENED':
      // Never that others were asked: when nobody has the function, or the rules refuse everyone, nobody is (SCRUM-221)
      return {
        title: 'A place is open',
        detail: `${slotWords(notification)}. ${notification.reason === 'NO_ANSWER' ? "The member didn't confirm" : "The member can't come"}. ${LOOKING}`,
      };
    case 'COVER_FILLED':
      return { title: 'Shift covered', detail: `${slotWords(notification)}.` };
    case 'SHIFT_CONFIRMATION_REQUESTED':
      return {
        title: `Confirm your shift ${whenWords(notification)}`,
        detail: `${shiftWords(notification)}. Are you coming?`,
      };
    case 'SHIFT_CONFIRMATION_EXPIRED':
      return {
        title: 'You did not confirm your shift',
        detail: `${shiftWords(notification)}. Your place was opened for others to cover.`,
      };
    case 'COVER_ESCALATED':
      return notification.reason === 'NO_ACCEPTANCE'
        ? { title: 'Nobody has covered yet', detail: `${slotWords(notification)}. Nobody accepted in time.` }
        : { title: 'Nobody can cover', detail: `${slotWords(notification)}. No member is free and qualified.` };
    case 'SWAP_REQUESTED':
      return {
        title: 'Can you swap shifts?',
        detail: `You give: ${formatShift(notification.counterpartRole, notification.previousStartsAt, notification.previousEndsAt)}. You take: ${formatShift(notification.role, notification.startsAt, notification.endsAt)}.`,
      };
    case 'SWAP_DECLINED': {
      const shifts = `Yours: ${formatShift(notification.role, notification.startsAt, notification.endsAt)}. Theirs: ${formatShift(notification.counterpartRole, notification.previousStartsAt, notification.previousEndsAt)}.`;
      // With a note, the colleague accepted and the rules refused it (SCRUM-219): nobody declined
      return notification.note
        ? { title: "Swap can't be done", detail: `${shifts} ${notification.note}` }
        : { title: 'Swap declined', detail: shifts };
    }
    case 'SWAP_APPLIED':
      return {
        title: 'Swap done',
        detail: `${formatShift(notification.role, notification.startsAt, notification.endsAt)} and ${formatShift(notification.counterpartRole, notification.previousStartsAt, notification.previousEndsAt)}.`,
      };
    case 'SWAP_APPROVAL_REQUESTED':
      return {
        title: 'Approve swap?',
        detail: `${formatShift(notification.role, notification.startsAt, notification.endsAt)} and ${formatShift(notification.counterpartRole, notification.previousStartsAt, notification.previousEndsAt)}. Both passed the rules check when it was accepted.`,
      };
    case 'SWAP_REJECTED': {
      const shifts = `${formatShift(notification.role, notification.startsAt, notification.endsAt)} and ${formatShift(notification.counterpartRole, notification.previousStartsAt, notification.previousEndsAt)}.`;
      // A published week changed one of them (SCRUM-206): nobody rejected it
      return notification.reason === 'SHIFT_CHANGED'
        ? { title: "Swap can't be done", detail: `${shifts} One of the two shifts changed, so the swap did not go ahead.` }
        : { title: 'Swap rejected', detail: `${shifts} Rejected: ${notification.note ?? 'no reason given'}` };
    }
    case 'COVER_APPROVAL_REQUESTED':
      return { title: 'Approve cover?', detail: `${slotWords(notification)}. The member passed the rules check when asked.` };
    case 'COVER_APPROVED':
      return { title: 'Cover approved', detail: `${slotWords(notification)}. You are covering this shift.` };
    case 'COVER_REJECTED':
      return {
        title: 'Cover rejected',
        detail: `${slotWords(notification)}. Rejected: ${notification.note ?? 'no reason given'}`,
      };
    case 'COVER_ASSIGNED':
      return {
        title: 'You were assigned to a shift',
        detail: `${slotWords(notification)}. Nobody took it, so a supervisor assigned you. Reason: ${notification.note ?? 'no reason given'}`,
      };
    case 'EXTRA_HOURS_REQUESTED':
      return { title: 'Extra hours to approve', detail: `${shiftWords(notification)}. Open to decide.` };
    case 'EXTRA_HOURS_CONTESTED':
      return { title: 'Extra hours contested', detail: `${shiftWords(notification)}. Open to decide again.` };
    case 'EXTRA_HOURS_APPROVED':
      return { title: 'Extra hours approved', detail: shiftWords(notification) };
    case 'EXTRA_HOURS_REJECTED':
      return {
        title: 'Extra hours rejected',
        detail: `${shiftWords(notification)}. Rejected: ${sentence(notification.note)} Open to contest it.`,
      };
    case 'EXTRA_HOURS_REJECTED_AGAIN':
      return {
        title: 'Extra hours rejected again',
        detail: `${shiftWords(notification)}. Rejected: ${sentence(notification.note)} This is final in Escala.`,
      };
    // SCRUM-83: to the supervisor only; the API writes the sentence, which names only that member
    case 'COVER_OVERLOAD':
      return {
        title: 'A member is covering often',
        detail: notification.note ?? 'A member has covered much more than the corps\' average this month.',
      };
  }
}

/** What someone wrote, before another sentence: with a full stop only when it has no end of its own (SCRUM-182). */
function sentence(note?: string | null): string {
  const text = (note ?? 'no reason given').trim();
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

/** What the member sees under a shift confirmation after answering it (SCRUM-70). */
export function presenceAnswer(decision: 'COMING' | 'CANNOT_COME'): CoverAnswer {
  return { note: answeredPresenceNote(decision) ?? '', done: true };
}

/** The note under a confirmation that was already answered, including one read back after a refresh. */
export function answeredPresenceNote(status: string | null | undefined): string | null {
  if (status === 'COMING') {
    return "Thanks, you're coming.";
  }
  if (status === 'CANNOT_COME') {
    return `Thanks, you can't come. The supervisor was told, and ${LOOKING}`;
  }
  if (status === 'NO_ANSWER') {
    return 'You did not confirm in time.';
  }
  return null;
}

/** What a member sees under a request to cover once the shift is theirs (SCRUM-73). */
export const COVERING = 'You are covering this shift.';

/** What a member sees while their swap or cover waits for the supervisor (SCRUM-74). */
export const WAITING_FOR_SUPERVISOR = 'Waiting for the supervisor.';

// The body of a refused answer (409). Of a cover (CoverConflict), a code, or only a message when the rules do not let the
// member have it; of a swap, a message and the code in errors
interface Refusal {
  code?: string;
  reason?: string | null;
  message?: string;
  errors?: { code?: string }[];
}

/**
 * When the rules do not let the member have a cover (SCRUM-204): they are being checked again with the shifts they have
 * now, or the API's sentence says why, after `cannot`. Null when the answer says something else. `who` is what is checked:
 * of a swap, both members (SCRUM-229).
 */
function rulesAnswer(
  status: number,
  { code, message, errors }: Refusal,
  who: string,
  cannot: string,
  refused: Omit<CoverAnswer, 'note'>,
): CoverAnswer | null {
  if (status !== 409 || code || errors || typeof message !== 'string' || !message) {
    return null;
  }
  if (message === 'Check pending') {
    return { note: `Escala is checking ${who} again. Try again in a moment.`, done: false };
  }
  // The API sends the code of a rule that it has no sentence for
  return { note: `${cannot} ${message.replace(/\bRN\d+\b/g, 'A rule refuses it ($&).')}`, ...refused };
}

/**
 * The answer to the supervisor's Approve or Reject (SCRUM-74): 200 decided; 409 already decided or no longer valid,
 * with the API's sentence when it gives one; anything else can be tried again.
 */
export function decisionAnswer(
  decision: 'approve' | 'reject',
  status: number,
  body: unknown,
  kind: 'swap' | 'cover' = 'cover',
): CoverAnswer {
  if (status === 200) {
    return { note: decision === 'approve' ? 'Approved.' : 'Rejected.', done: true };
  }
  const refusal = (body ?? {}) as Refusal;
  const who = kind === 'swap' ? 'both members' : "this member's shifts";
  const rules = rulesAnswer(status, refusal, who, "Can't be approved.", { done: false, rejectOnly: true });
  if (rules) {
    return rules;
  }
  // Still waiting, but it can't be approved: the supervisor can still reject it
  if (status === 409 && refusal.code === 'no_longer_eligible') {
    return { note: "Can't be approved: the member is no longer free then.", done: false, rejectOnly: true };
  }
  if (status === 409 && refusal.errors?.[0]?.code === 'not_eligible') {
    return { note: refusal.message ?? "Can't be approved: the check is no longer valid.", done: false, rejectOnly: true };
  }
  if (status === 409 && (refusal.errors || refusal.code === 'not_awaiting' || refusal.code === 'closed')) {
    return { note: refusal.message ?? 'This is no longer waiting for approval.', done: true };
  }
  if (status === 403) {
    return { note: 'You may not approve this one.', done: true };
  }
  return { note: 'Could not send. Try again.', done: false };
}

/** Under a request to cover after "Not this time", which only marks it read (SCRUM-184). */
export const NOT_THIS_TIME = 'You can still say yes until someone else does.';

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
  if (status === 200) {
    return { note: COVERING, done: true };
  }
  if (status === 202) {
    return { note: WAITING_FOR_SUPERVISOR, done: true };
  }
  const refusal = (body ?? {}) as Refusal;
  const rules = rulesAnswer(status, refusal, 'your shifts', "You can't take it.", { done: true });
  if (rules) {
    return rules;
  }
  if (status === 409 && refusal.code === 'awaiting_approval') {
    return { note: "Another member's answer is waiting for the supervisor.", done: true };
  }
  if (status === 409 && refusal.code === 'already_filled') {
    return { note: 'Someone else covered it first.', done: true };
  }
  if (status === 409 && refusal.code === 'closed') {
    return { note: 'The shift has already started.', done: true };
  }
  if (status === 409 && refusal.code === 'no_longer_eligible') {
    return { note: noLongerFree(refusal.reason), done: true };
  }
  if (status === 404) {
    return { note: 'This cover is no longer open.', done: true };
  }
  return { note: 'Could not accept. Try again.', done: false };
}

function noLongerFree(reason?: string | null): string {
  if (reason === 'REJECTED') {
    return 'The supervisor rejected your answer, so you can no longer take it.';
  }
  const why = reason === 'ON_DUTY' ? 'you are on another shift then' : 'you are unavailable then';
  return `You can no longer take it: ${why}.`;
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
    return 'Just now';
  }
  if (ago < HOUR_MS) {
    const minutes = Math.floor(ago / MINUTE_MS);
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  }

  const today = todayInLisbon(now);
  const day = lisbonTime(createdAt).date;
  if (day === today) {
    const hours = Math.floor(ago / HOUR_MS);
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  }
  if (day === addDays(today, -1)) {
    return 'Yesterday';
  }
  if (day >= addDays(today, -6)) {
    return WEEKDAY.format(utcDate(day));
  }
  const format = day.slice(0, 4) === today.slice(0, 4) ? SHORT_DAY : SHORT_DAY_WITH_YEAR;
  return format.format(utcDate(day)).replace(',', '');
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
  const day = start.date === sent ? 'today' : start.date === addDays(sent, 1) ? 'tomorrow' : `on ${dayOf(notification.startsAt)}`;
  return `${day} at ${start.time}`;
}

// "Driver, Sat 5 Dec, 20:00 – 08:00 (next day)": a shift and its function, on the Lisbon clock
export function formatShift(role: string | null | undefined, startsAt?: string | null, endsAt?: string | null): string {
  const label = role && role in ROLE_LABELS ? ROLE_LABELS[role as keyof typeof ROLE_LABELS] : 'Shift';
  return `${label}, ${dayOf(startsAt)}, ${times(startsAt, endsAt)}`;
}

/** "Saturday 5 December, 20:00 – 24:00": the shift in full, for the question before "I can't come". */
export function shiftInFull(notification: AppNotification): string {
  const day = notification.startsAt ? longDay(lisbonTime(notification.startsAt).date) : 'A day of the week';
  return `${day}, ${times(notification.startsAt, notification.endsAt)}`;
}

// "Sat 5 Dec, 20:00 – 24:00"
function shiftWords(notification: AppNotification): string {
  return `${dayOf(notification.startsAt)}, ${times(notification.startsAt, notification.endsAt)}`;
}

// "Driver, Sat 5 Dec, 20:00 – 08:00 (next day)": the open slot's function and its shift
function slotWords(notification: AppNotification): string {
  if (!notification.role) {
    return `A place, ${shiftWords(notification)}`;
  }
  return formatShift(notification.role, notification.startsAt, notification.endsAt);
}

// "Thu 3 Dec", the day the shift starts on the Lisbon clock
function dayOf(instant?: string | null): string {
  return instant ? SHORT_DAY.format(utcDate(lisbonTime(instant).date)).replace(',', '') : 'A day of the week';
}

// "08:00 – 20:00"; an end at midnight is "24:00", and an end later the next day says so
function times(startsAt?: string | null, endsAt?: string | null): string {
  if (!startsAt || !endsAt) {
    return 'times not set';
  }
  const start = lisbonTime(startsAt);
  const end = lisbonTime(endsAt);
  if (end.date === addDays(start.date, 1)) {
    return end.time === '00:00' ? `${start.time} – 24:00` : `${start.time} – ${end.time} (next day)`;
  }
  return `${start.time} – ${end.time}`;
}

// "YYYY-MM-DD" as a date at midnight UTC, for the formats above
function utcDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}
