import { HttpErrorResponse } from '@angular/common/http';
import { InvalidField } from '../members/member.service';
import { mondayOfIsoWeek } from '../schedule/iso-week';
import { lisbonTime } from '../schedule/shift-time';
import { weekRange } from '../schedule/week-label';
import { ExtraHours, ExtraHoursKind, ExtraHoursStatus, WeekExtraHours } from './extra-hours.service';

/** The words of the Extra hours page (SCRUM-84). Times are on the Lisbon clock (ADR 0012). */

export const KIND_LABELS: Readonly<Record<ExtraHoursKind, string>> = {
  EXTENSION: 'Shift extension',
  CALL_OUT: 'Off-hours call-out',
};

export const STATUS_LABELS: Readonly<Record<ExtraHoursStatus, string>> = {
  IN_PROGRESS: 'In progress',
  WAITING: 'Waiting for approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CONTESTED: 'Contested, waiting for approval',
  REJECTED_AGAIN: 'Rejected again',
};

export const FINAL_REJECTION =
  'Rejected again. This is final in Escala. To contest it again, speak to your commander in person.';

const DAY = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** "Tue 8 Dec, 20:00" */
export function moment(instant: string): string {
  return `${DAY.format(new Date(instant)).replace(',', '')}, ${lisbonTime(instant).time}`;
}

/** "Tue 8 Dec, 20:00 – 22:30", and with the day of the end when it is another: "Tue 8 Dec, 20:00 – Wed 9 Dec, 02:00" */
export function period(startsAt: string, endsAt: string): string {
  const sameDay = lisbonTime(startsAt).date === lisbonTime(endsAt).date;
  return `${moment(startsAt)} – ${sameDay ? lisbonTime(endsAt).time : moment(endsAt)}`;
}

/** 150 is "2 h 30 min", with spaces that do not break, so it stays on one line (SCRUM-182) */
export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 || rest === 0 ? `${hours}\u00a0h` : '', rest > 0 ? `${rest}\u00a0min` : '']
    .filter(Boolean)
    .join('\u00a0');
}

/** When it was and how long: "Tue 8 Dec, 20:00 – 22:30 (2 h 30 min)", or "Since Tue 8 Dec, 20:00" while it goes on. */
export function served(request: ExtraHours): string {
  if (!request.endsAt) {
    return `Since ${moment(request.startsAt)}`;
  }
  const minutes = (Date.parse(request.endsAt) - Date.parse(request.startsAt)) / 60_000;
  return `${period(request.startsAt, request.endsAt)} (${duration(minutes)})`;
}

/** "7 – 13 December 2026: 3 h approved + 8 h now = 11 h. The limit is 10 h." */
export function weekLine(week: WeekExtraHours): string {
  const total = duration(week.approvedMinutes + week.requestMinutes);
  const sum = `${duration(week.approvedMinutes)} approved + ${duration(week.requestMinutes)} now = ${total}`;
  return `${weekRange(mondayOfIsoWeek(week.week))}: ${sum}. The limit is ${week.limitHours}\u00a0h.`;
}

const FIELD_ERRORS: Readonly<Record<string, string>> = {
  'reason required': 'Write a reason.',
  'comment required': 'Write a comment.',
  'startsAt required': 'Fill in the day and time it started.',
  'endsAt required': 'Fill in the day and time it ended.',
  'startsAt in_the_future': 'The start is in the future.',
  'endsAt in_the_future': 'The end is in the future.',
};

const ERRORS: Readonly<Record<string, string>> = {
  too_long: 'Use 500 characters at most.',
  ends_before_start: 'The end must be after the start.',
  over_24_hours: 'It can last 24 hours at most.',
  too_old: 'It started more than 30 days ago, so it can no longer be registered.',
  overlaps_shift: 'You had a shift at that time.',
  overlaps_request: 'You already registered this time.',
  unknown_shift: 'This shift is no longer yours.',
  shift_not_ended: 'This shift has not ended yet.',
  cannot_contest: 'It was already contested or decided.',
  time_taken: "You registered this time again, so this one can't be contested.",
  not_in_progress: 'It already has an end.',
  not_waiting: 'Someone already decided it, or it changed. The list is up to date now.',
};

const NOT_SAVED = 'Could not save. Try again.';

/** Why one field is refused, in words. */
export function fieldError({ field, code }: InvalidField): string {
  return FIELD_ERRORS[`${field} ${code}`] ?? ERRORS[code] ?? 'Not valid.';
}

/** The fields the API refused (400), by name; empty for any other failure. */
export function fieldErrors(failure: HttpErrorResponse): Record<string, string> {
  const errors = (failure.error as { errors?: InvalidField[] } | null)?.errors ?? [];
  return Object.fromEntries(errors.map((error) => [error.field, fieldError(error)]));
}

/** A failure in one sentence: the reason of a 400 or a 409, or that it can be tried again. */
export function failureText(failure: HttpErrorResponse): string {
  const code = (failure.error as { code?: string } | null)?.code;
  return Object.values(fieldErrors(failure))[0] ?? (code && ERRORS[code]) ?? NOT_SAVED;
}
