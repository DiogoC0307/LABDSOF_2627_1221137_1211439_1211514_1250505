import { HttpErrorResponse } from '@angular/common/http';
import { InvalidField } from '../members/member.service';
import { mondayOfIsoWeek } from '../schedule/iso-week';
import { lisbonTime } from '../schedule/shift-time';
import { weekRange } from '../schedule/week-label';
import { dateFormat } from '../shared/dates';
import { Text } from '../shared/language';
import { COMMON } from '../shared/texts';
import { ExtraHours, WeekExtraHours } from './extra-hours.service';
import { ERRORS, EXTRA_HOURS, FIELD_ERRORS } from './texts';

/** Times are on the Lisbon clock (ADR 0012). */
const DAY = dateFormat({
  timeZone: 'Europe/Lisbon',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** "Tue 8 Dec, 20:00" */
export function moment(instant: string): string {
  return `${DAY(new Date(instant))}, ${lisbonTime(instant).time}`;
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
    return EXTRA_HOURS().since(moment(request.startsAt));
  }
  const minutes = (Date.parse(request.endsAt) - Date.parse(request.startsAt)) / 60_000;
  return `${period(request.startsAt, request.endsAt)} (${duration(minutes)})`;
}

/** "7 – 13 December 2026: 3 h approved + 8 h now = 11 h. The limit is 10 h." */
export function weekLine(week: WeekExtraHours): string {
  const total = duration(week.approvedMinutes + week.requestMinutes);
  const { weekSum, weekLimit } = EXTRA_HOURS();
  const sum = weekSum(duration(week.approvedMinutes), duration(week.requestMinutes), total);
  return `${weekRange(mondayOfIsoWeek(week.week))}: ${sum}. ${weekLimit(week.limitHours)}`;
}

/** Why one field is refused, in words. */
export function fieldError({ field, code }: InvalidField): string {
  const [ofField, others]: Partial<Record<string, string>>[] = [FIELD_ERRORS(), ERRORS()];
  return ofField[`${field} ${code}`] ?? others[code] ?? EXTRA_HOURS().notValid;
}

/** The fields the API refused (400), by name; empty for any other failure. */
export function fieldErrors(failure: HttpErrorResponse): Record<string, Text> {
  const errors = (failure.error as { errors?: InvalidField[] } | null)?.errors ?? [];
  return Object.fromEntries(errors.map((error) => [error.field, () => fieldError(error)]));
}

/** A failure in one sentence: the reason of a 400 or a 409, or that it can be tried again. */
export function failureText(failure: HttpErrorResponse): Text {
  const code = (failure.error as { code?: string } | null)?.code ?? '';
  return (
    Object.values(fieldErrors(failure))[0] ??
    (() => (ERRORS() as Partial<Record<string, string>>)[code] ?? COMMON().couldNotSave)
  );
}
