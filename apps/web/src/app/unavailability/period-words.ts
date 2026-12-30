import { capitalized } from '../shared/dates';
import { WEEKDAYS } from '../shared/labels';
import { addDays, dayAndMonth, dayNumber, longDay, longWeekday, mondayOf, weekDays } from '../schedule/iso-week';
import { formatLisbon } from './lisbon-time';
import { PERIODS } from './texts';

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
  const days = capitalized(range(first, last, today));
  if (from === '00:00' && until === '24:00') {
    return { days, time: PERIODS().allDay };
  }
  return {
    days,
    time:
      first === last
        ? `${from} – ${until}`
        : capitalized(PERIODS().fromTo(longWeekday(first), from, longWeekday(last), until)),
  };
}

/**
 * Everything that saving the proposal sends, as escala-api reads it: the times are those of every day, and an end that
 * is not after the start is on the next day.
 */
export function proposalWords(period: PeriodDates, today: string): PeriodWords {
  const { startDate, endDate, weekdays, startTime, endTime } = period;
  if (startDate === '' || endDate === '' || endDate < startDate) {
    return { days: PERIODS().chooseDays, time: '' };
  }
  const oneDay = startDate === endDate;
  const everyDay = weekdays.length === 0 || weekdays.length === WEEKDAYS.length;
  const all = range(startDate, endDate, today);
  const days =
    everyDay || (oneDay && weekdays.includes(weekdayCode(startDate)))
      ? capitalized(all)
      : `${everyWeek(weekdays)}, ${all}`;

  if (startTime === '' && endTime === '') {
    return { days, time: PERIODS().allDay };
  }
  if (startTime === '' || endTime === '') {
    return { days, time: PERIODS().chooseTimes };
  }
  const nextDay = endTime <= startTime ? PERIODS().nextDay : '';
  return { days, time: `${startTime} – ${endTime}${nextDay}${oneDay ? '' : PERIODS().eachDay}` };
}

/** "Saturday 26 December", "9 – 10 January" or "30 January – 2 February", with the year only where it is needed. */
function range(first: string, last: string, today: string): string {
  if (first === last) {
    return longDay(first) + year(first, today);
  }
  const end = `${dayAndMonth(last)}${year(last, today)}`;
  return first.slice(0, 7) === last.slice(0, 7)
    ? `${dayNumber(first)} – ${end}`
    : `${dayAndMonth(first)}${year(first, today)} – ${end}`;
}

function year(date: string, today: string): string {
  const near = date >= addDays(today, -HALF_A_YEAR) && date <= addDays(today, HALF_A_YEAR);
  return near ? '' : PERIODS().ofYear(date.slice(0, 4));
}

function weekdayCode(date: string): string {
  return WEEKDAYS[weekDays(mondayOf(date)).indexOf(date)];
}

/** "Saturdays", "Saturdays and Sundays", "Mondays, Tuesdays and Fridays". */
function everyWeek(codes: string[]): string {
  const { weekdays, and } = PERIODS();
  const names = weekdays.filter((_, index) => codes.includes(WEEKDAYS[index]));
  const last = names.pop()!;
  return capitalized(names.length === 0 ? last : names.join(', ') + and + last);
}
