import { lisbonToUtc } from './lisbon-time';
import { proposalWords, savedPeriodWords } from './period-words';

const TODAY = '2026-12-24';

/** Dates in words, never codes or ISO dates (SCRUM-185 AC2). Synthetic data only. */
describe('A period in words', () => {
  const proposal = { startDate: '2026-12-26', endDate: '2026-12-26', weekdays: [], startTime: '', endTime: '' };

  it.each([
    ['one morning', {}, { startTime: '08:00', endTime: '14:00' }, 'Saturday 26 December', '08:00 – 14:00'],
    ['one whole day', {}, {}, 'Saturday 26 December', 'All day'],
    ['a night', {}, { startTime: '22:00', endTime: '06:00' }, 'Saturday 26 December', '22:00 – 06:00 the next day'],
    ['days of one month', { startDate: '2027-01-09', endDate: '2027-01-10' }, {}, '9 – 10 January', 'All day'],
    ['days of two months', { endDate: '2027-01-02' }, {}, '26 December – 2 January', 'All day'],
    [
      'the same hours on several days',
      { startDate: '2027-01-04', endDate: '2027-01-08' },
      { startTime: '08:00', endTime: '14:00' },
      '4 – 8 January',
      '08:00 – 14:00, each day',
    ],
    [
      'nights on several days',
      { startDate: '2027-01-04', endDate: '2027-01-08' },
      { startTime: '20:00', endTime: '08:00' },
      '4 – 8 January',
      '20:00 – 08:00 the next day, each day',
    ],
    ['one weekday', { endDate: '2027-01-31', weekdays: ['SAT'] }, {}, 'Saturdays, 26 December – 31 January', 'All day'],
    [
      'three weekdays, in the order of the week',
      { startDate: '2027-01-01', endDate: '2027-01-31', weekdays: ['FRI', 'MON', 'TUE'] },
      {},
      'Mondays, Tuesdays and Fridays, 1 – 31 January',
      'All day',
    ],
    [
      'every weekday is every day',
      { startDate: '2027-01-04', endDate: '2027-01-10', weekdays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] },
      {},
      '4 – 10 January',
      'All day',
    ],
    ['the weekday of the one day', { weekdays: ['SAT'] }, {}, 'Saturday 26 December', 'All day'],
    ['a weekday that is not the one day', { weekdays: ['MON'] }, {}, 'Mondays, Saturday 26 December', 'All day'],
    ['no end yet', { endDate: '' }, {}, 'Choose the days', ''],
    ['one time only', {}, { startTime: '08:00' }, 'Saturday 26 December', 'Choose both times'],
  ])('TC-SCRUM-185-02 a proposal says all that is saved: %s', (_case, dates, times, days, time) => {
    expect(proposalWords({ ...proposal, ...dates, ...times }, TODAY)).toEqual({ days, time });
  });

  it.each([
    ['one morning', ['2027-01-02', '08:00'], ['2027-01-02', '14:00'], 'Saturday 2 January', '08:00 – 14:00'],
    ['whole days', ['2027-01-09', ''], ['2027-01-11', ''], '9 – 10 January', 'All day'],
    ['one whole day', ['2027-01-09', ''], ['2027-01-10', ''], 'Saturday 9 January', 'All day'],
    ['until midnight', ['2027-01-02', '20:00'], ['2027-01-03', ''], 'Saturday 2 January', '20:00 – 24:00'],
    ['a night', ['2027-01-02', '20:00'], ['2027-01-03', '08:00'], '2 – 3 January', 'Saturday 20:00 to Sunday 08:00'],
    ['in summer time', ['2027-04-03', ''], ['2027-04-04', ''], 'Saturday 3 April', 'All day'],
    ['a year ago', ['2026-01-02', ''], ['2026-01-04', ''], '2 – 3 January 2026', 'All day'],
  ])('TC-SCRUM-185-02 a saved period in words: %s', (_case, [first, from], [last, until], days, time) => {
    expect(savedPeriodWords(lisbonToUtc(first, from), lisbonToUtc(last, until), TODAY)).toEqual({ days, time });
  });
});
