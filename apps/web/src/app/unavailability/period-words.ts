import { WEEKDAY_LABELS } from '../shared/labels';
import { addDays, longDay } from '../schedule/iso-week';
import { formatLisbon } from './lisbon-time';

/** A period as a person says it: "Saturday 26 December" and "08:00 – 14:00". */
export interface PeriodWords {
  days: string;
  time: string;
}

/** The dates, weekdays and times of a proposal, with empty strings and an empty list for what is not there. */
export interface PeriodDates {
  startDate: string;
  endDate: string;
  weekdays: string[];
  startTime: string;
  endTime: string;
}

const WEEKDAYS = Object.keys(WEEKDAY_LABELS);
/** A date further from today than this has its year: without it, it could be the one of another year. */
const HALF_A_YEAR = 183;

/** A saved period, from its instants: the end is the first moment after it. */
export function savedPeriodWords(startsAt: string, endsAt: string, today: string): PeriodWords {
  const [first, from] = formatLisbon(startsAt).split(' ');
  let [last, until] = formatLisbon(endsAt).split(' ');
  if (until === '00:00') {
    last = addDays(last, -1);
    until = '24:00';
  }
  const days = range(first, last, today);
  if (from === '00:00' && until === '24:00') {
    return { days, time: 'All day' };
  }
  return {
    days,
    time: first === last ? `${from} – ${until}` : `${weekday(first)} ${from} to ${weekday(last)} ${until}`,
  };
}

/**
 * Everything that saving the proposal sends, as escala-api reads it: the times are those of every day, and an end that
 * is not after the start is on the next day.
 */
export function proposalWords(period: PeriodDates, today: string): PeriodWords {
  const { startDate, endDate, weekdays, startTime, endTime } = period;
  if (startDate === '' || endDate === '' || endDate < startDate) {
    return { days: 'Choose the days', time: '' };
  }
  const oneDay = startDate === endDate;
  const everyDay = weekdays.length === 0 || weekdays.length === WEEKDAYS.length;
  const chosen = WEEKDAYS.filter((day) => weekdays.includes(day)).map((day) => WEEKDAY_LABELS[day]);
  const all = range(startDate, endDate, today);
  const days = everyDay || (oneDay && chosen.includes(weekday(startDate))) ? all : `${plural(chosen)}, ${all}`;

  if (startTime === '' && endTime === '') {
    return { days, time: 'All day' };
  }
  if (startTime === '' || endTime === '') {
    return { days, time: 'Choose both times' };
  }
  const nextDay = endTime <= startTime ? ' the next day' : '';
  return { days, time: `${startTime} – ${endTime}${nextDay}${oneDay ? '' : ', each day'}` };
}

/** "Saturday 26 December", "9 – 10 January" or "30 January – 2 February", with the year only where it is needed. */
function range(first: string, last: string, today: string): string {
  if (first === last) {
    return longDay(first) + year(first, today);
  }
  const [, day, month] = longDay(first).split(' ');
  const [, lastDay, lastMonth] = longDay(last).split(' ');
  const end = `${lastDay} ${lastMonth}${year(last, today)}`;
  return first.slice(0, 7) === last.slice(0, 7)
    ? `${day} – ${end}`
    : `${day} ${month}${year(first, today)} – ${end}`;
}

function year(date: string, today: string): string {
  const near = date >= addDays(today, -HALF_A_YEAR) && date <= addDays(today, HALF_A_YEAR);
  return near ? '' : ` ${date.slice(0, 4)}`;
}

function weekday(date: string): string {
  return longDay(date).split(' ')[0];
}

/** "Saturdays", "Saturdays and Sundays", "Mondays, Tuesdays and Fridays". */
function plural(days: string[]): string {
  const names = days.map((day) => `${day}s`);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
