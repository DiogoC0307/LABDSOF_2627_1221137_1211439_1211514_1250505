import { capitalized, dateFormat } from '../shared/dates';

/**
 * The week of the schedule: an ISO 8601 week, Monday to Sunday (RN12 week, SCRUM-65), as the API's
 * GET /api/v1/piquetes?week=2026-W48 expects. Dates are "YYYY-MM-DD" days as the corps sees them in Lisbon;
 * the arithmetic runs in UTC so the device's time zone and clock changes never shift a day.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const LISBON_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Lisbon',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const MONTH_YEAR = dateFormat({ timeZone: 'UTC', month: 'long', year: 'numeric' });
const SHORT_WEEKDAY = dateFormat({ timeZone: 'UTC', weekday: 'short' });
const LONG_WEEKDAY = dateFormat({ timeZone: 'UTC', weekday: 'long' });
const DAY_MONTH = dateFormat({ timeZone: 'UTC', day: 'numeric', month: 'long' });
const LONG_DAY = dateFormat({ timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

function toUtc(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today in Lisbon, whatever the device's time zone ("en-CA" formats as YYYY-MM-DD). */
export function todayInLisbon(now: Date = new Date()): string {
  return LISBON_DATE.format(now);
}

/** The Monday of the week that holds the date. */
export function mondayOf(date: string): string {
  const day = toUtc(date);
  const daysSinceMonday = (day.getUTCDay() + 6) % 7;
  return toIso(new Date(day.getTime() - daysSinceMonday * DAY_MS));
}

/** The date a number of days later (or earlier, when negative). */
export function addDays(date: string, days: number): string {
  return toIso(new Date(toUtc(date).getTime() + days * DAY_MS));
}

/** The seven days of the week that starts on that Monday. */
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** The number of the ISO week of that Monday, 1 to 53: the week belongs to the year of its Thursday. */
export function isoWeekNumber(monday: string): number {
  const thursday = toUtc(addDays(monday, 3));
  const dayOfYear = Math.round((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / DAY_MS);
  return Math.floor(dayOfYear / 7) + 1;
}

/** The ISO week of that Monday, e.g. "2026-W48", in the year of its Thursday. */
export function isoWeek(monday: string): string {
  const year = toUtc(addDays(monday, 3)).getUTCFullYear();
  return `${year}-W${String(isoWeekNumber(monday)).padStart(2, '0')}`;
}

/** The Monday of an ISO week such as "2026-W48": the week with the year's 4 January is its week 1. */
export function mondayOfIsoWeek(week: string): string {
  const [year, number] = week.split('-W').map(Number);
  return addDays(mondayOf(toIso(new Date(Date.UTC(year, 0, 4)))), (number - 1) * 7);
}

/** The first day of the date's month. */
export function firstOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** The first day of the month a number of months later (or earlier, when negative). */
export function addMonths(first: string, months: number): string {
  const day = toUtc(first);
  return toIso(new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + months, 1)));
}

/** The Mondays of the weeks that show a day of that month, as rows of a calendar (4 to 6 of them). */
export function monthMondays(first: string): string[] {
  const last = addDays(addMonths(first, 1), -1);
  const mondays: string[] = [];
  for (let monday = mondayOf(first); monday <= last; monday = addDays(monday, 7)) {
    mondays.push(monday);
  }
  return mondays;
}

/** A calendar heading, e.g. "November 2026" or "Novembro de 2026". */
export function monthTitle(first: string): string {
  return capitalized(MONTH_YEAR(toUtc(first)));
}

/** A column heading, e.g. "Mon 23" or "Seg 23". */
export function shortDay(date: string): string {
  return `${shortWeekday(date)} ${dayNumber(date)}`;
}

/** The weekday of a column heading, e.g. "Mon" or "Seg". */
export function shortWeekday(date: string): string {
  return capitalized(SHORT_WEEKDAY(toUtc(date)));
}

export function dayNumber(date: string): number {
  return toUtc(date).getUTCDate();
}

/** A day in a sentence, e.g. "Monday 23 November" or "segunda-feira, 23 de novembro". */
export function longDay(date: string): string {
  return LONG_DAY(toUtc(date));
}

/** Only its weekday, e.g. "Monday" or "segunda-feira". */
export function longWeekday(date: string): string {
  return LONG_WEEKDAY(toUtc(date));
}

/** Only its day and month, e.g. "23 November" or "23 de novembro". */
export function dayAndMonth(date: string): string {
  return DAY_MONTH(toUtc(date));
}
