import { ComponentFixture, TestBed } from '@angular/core/testing';
import { http, setValue, signInAs, testProviders } from '../testing/test-support';
import { CorpsSettings } from './corps-settings';

const LIMITS = '/api/v1/hour-limits';
const HISTORY = '/api/v1/hour-limits/history';
const DEFAULTS = {
  weeklyHours: { professional: 40, volunteer: 24 },
  extraHours: { professional: 10, volunteer: 8 },
  volunteerShift: { shorterThan: 12 },
  minimumRest: {
    afterShortShift: 11,
    afterDayShift: 24,
    afterNightShift: 48,
    afterFullDayShift: 72,
  },
};

/** The hour limits (SCRUM-177) and the minimum rest (SCRUM-203) on the Settings page, with the page's own button. */
describe('Hour limits', () => {
  let fixture: ComponentFixture<CorpsSettings>;
  let page: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    signInAs('ADMIN');
    await TestBed.configureTestingModule({
      imports: [CorpsSettings],
      providers: testProviders,
    }).compileComponents();
    fixture = TestBed.createComponent(CorpsSettings);
    page = fixture.nativeElement;
    document.body.append(page);
    fixture.detectChanges();
    http()
      .expectOne('/api/v1/corps-settings')
      .flush({ approvalRequired: false, approvingRank: null });
    http()
      .expectOne(LIMITS)
      .flush({
        ...DEFAULTS,
        changedBy: null,
        changedAt: null,
        minimumRestChangedBy: null,
        minimumRestChangedAt: null,
      });
    fixture.detectChanges();
  });

  afterEach(() => {
    http().verify();
    page.remove();
    localStorage.clear();
  });

  const field = (id: string) => page.querySelector<HTMLInputElement>(`#${id}`)!;
  const errorOf = (id: string) => page.querySelector(`#${id}-error`)?.textContent?.trim();
  const section = (id = 'hour-limits') =>
    page.querySelector<HTMLElement>(`section[aria-labelledby="${id}-title"]`)!;
  const put = () =>
    http().expectOne((request) => request.method === 'PUT' && request.url === LIMITS);

  async function settle(): Promise<void> {
    await new Promise((done) => setTimeout(done)); // the page saves with promises
    fixture.detectChanges();
  }

  async function save(): Promise<void> {
    page.querySelector<HTMLButtonElement>('button.save')!.click();
    await settle();
  }

  it('TC-SCRUM-177-01 shows the four limits, each with its name and its group, and saves a changed one', async () => {
    const shown = Array.from(section().querySelectorAll('fieldset'), (group) => [
      group.querySelector('legend')!.textContent,
      ...Array.from(
        group.querySelectorAll('input'),
        (input) => `${input.labels![0].textContent} ${input.value}`,
      ),
    ]);
    expect(shown).toEqual([
      ['Volunteers', 'Per week 24', 'Extra per week 8', 'Shift shorter than 12'],
      ['Professionals', 'Per week 40', 'Extra per week 10'],
    ]);
    expect(section().textContent).toContain(
      'Whole hours, from 1 to 168. The shift limit of volunteers: from 1 to 24. The next check uses the new weekly and shift limits.',
    );
    expect(section().querySelector('.changed')?.textContent).toBe('Not changed yet.');

    setValue(field('weekly-volunteer'), ' 30 ');
    await save();
    const saved = put();
    expect(saved.request.body).toEqual({
      ...DEFAULTS,
      weeklyHours: { professional: 40, volunteer: 30 },
    });
    // 23:30 UTC on 30 June is 00:30 on 1 July in Lisbon
    saved.flush({
      ...saved.request.body,
      changedBy: 'Synthetic Admin',
      changedAt: '2027-06-30T23:30:00Z',
    });
    await settle();
    expect(page.querySelector('output')?.textContent?.trim()).toBe('Saved.');
    expect(section().querySelector('.changed')?.textContent).toBe(
      'Changed by Synthetic Admin on 1 July 2027',
    );
  });

  it('TC-SCRUM-203-01, 02 shows the four rests with their names, and saves a changed one with its own "Changed by"', async () => {
    const rest = section('minimum-rest');
    expect(rest.querySelector('h2')?.textContent.trim()).toBe('Minimum rest');
    expect(
      Array.from(rest.querySelectorAll('input'), (input) => [
        input.closest('fieldset')!.querySelector('legend')?.textContent,
        input.labels![0].textContent,
        input.value,
      ]),
    ).toEqual([
      [undefined, 'After a shift under 12\u00a0h, and any volunteer shift', '11'],
      ['Professionals', 'After a day shift of 12\u00a0h or more', '24'],
      ['Professionals', 'After a night shift of 12\u00a0h or more', '48'],
      ['Professionals', 'After a 24\u00a0h shift', '72'],
    ]);
    expect(rest.querySelector('.changed')?.textContent).toBe('Not changed yet.');

    setValue(field('rest-day-shift'), '36');
    await save();
    const saved = put();
    expect(saved.request.body).toEqual({
      ...DEFAULTS,
      minimumRest: { ...DEFAULTS.minimumRest, afterDayShift: 36 },
    });
    saved.flush({
      ...saved.request.body,
      changedBy: null,
      changedAt: null,
      minimumRestChangedBy: 'Synthetic Admin',
      minimumRestChangedAt: '2026-12-30T10:00:00Z',
    });
    await settle();
    expect(rest.querySelector('.changed')?.textContent).toBe(
      'Changed by Synthetic Admin on 30 December 2026',
    );
    expect(section().querySelector('.changed')?.textContent).toBe('Not changed yet.');
  });

  it.each([
    ['rest-night-shift', '', 'Enter the hours.'],
    ['rest-night-shift', '1.5', 'Use a whole number.'],
    ['rest-night-shift', '0', 'Use a number from 1 to 72.'],
    ['rest-night-shift', '-1', 'Use a number from 1 to 72.'],
    ['rest-night-shift', '73', 'Use a number from 1 to 72.'],
    ['volunteer-shift', '', 'Enter the hours.'],
    ['volunteer-shift', '1.5', 'Use a whole number.'],
    ['volunteer-shift', '0', 'Use a number from 1 to 24.'],
    ['volunteer-shift', '25', 'Use a number from 1 to 24.'],
  ])(
    'TC-SCRUM-203-03, 07 refuses in %s "%s" under its field and saves nothing',
    async (id, value, message) => {
      setValue(field(id), value);
      await save();
      http().expectNone((request) => request.method === 'PUT');
      expect(errorOf(id)).toBe(message);
      expect(document.activeElement).toBe(field(id));
    },
  );

  it.each([
    ['1', '1'],
    ['72', '24'],
  ])(
    'TC-SCRUM-203-03, 07 accepts a rest of %s and a volunteer shift limit of %s',
    async (rest, shift) => {
      setValue(field('rest-short-shift'), rest);
      setValue(field('volunteer-shift'), shift);
      await save();
      const saved = put();
      expect(saved.request.body.minimumRest.afterShortShift).toBe(Number(rest));
      expect(saved.request.body.volunteerShift.shorterThan).toBe(Number(shift));
      saved.flush(saved.request.body);
      await settle();
    },
  );

  it('sends nothing when no value changed', async () => {
    setValue(field('weekly-volunteer'), '024');
    await save();
    http().expectNone((request) => request.method === 'PUT');
    expect(page.querySelector('output')?.textContent?.trim()).toBe('Saved.');
  });

  it.each([
    ['', 'Enter the hours.'],
    ['1.5', 'Use a whole number.'],
    ['ten', 'Use a whole number.'],
    ['0', 'Use a number from 1 to 168.'],
    ['-1', 'Use a number from 1 to 168.'],
    ['169', 'Use a number from 1 to 168.'],
  ])('TC-SCRUM-177-03 refuses "%s" under its field and saves nothing', async (value, message) => {
    setValue(field('extra-professional'), value);
    await save();
    http().expectNone((request) => request.method === 'PUT');
    expect(errorOf('extra-professional')).toBe(message);
    expect(field('extra-professional').getAttribute('aria-invalid')).toBe('true');
    expect(field('extra-professional').getAttribute('aria-describedby')).toContain(
      'extra-professional-error',
    );
    expect(document.activeElement).toBe(field('extra-professional'));

    setValue(field('extra-professional'), '12');
    fixture.detectChanges();
    expect(errorOf('extra-professional')).toBeUndefined();
    expect(field('extra-professional').hasAttribute('aria-invalid')).toBe(false);
  });

  it.each(['1', '168'])('TC-SCRUM-177-03 accepts %s', async (value) => {
    setValue(field('weekly-professional'), value);
    await save();
    const saved = put();
    expect(saved.request.body.weeklyHours.professional).toBe(Number(value));
    saved.flush({
      ...saved.request.body,
      changedBy: 'Synthetic Admin',
      changedAt: '2026-12-23T10:00:00Z',
    });
    await settle();
  });

  it('TC-SCRUM-177-03 shows what the API refuses under its field', async () => {
    setValue(field('weekly-volunteer'), '30');
    await save();
    put().flush(
      { errors: [{ field: 'weeklyHours.volunteer', code: 'too_large' }] },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle();
    expect(errorOf('weekly-volunteer')).toBe('Use a number from 1 to 168.');
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('output')?.textContent?.trim()).toBe('');
  });

  it('TC-SCRUM-177-05 lists each change with the old and the new value, who and when, and reads it again after a save', async () => {
    const history = page.querySelector<HTMLButtonElement>('.history-toggle')!;
    expect(history.getAttribute('aria-expanded')).toBe('false');
    history.click();
    fixture.detectChanges();
    expect(history.getAttribute('aria-expanded')).toBe('true');
    http().expectOne(HISTORY).flush([]);
    fixture.detectChanges();
    expect(page.querySelector('#hour-limits-history')?.textContent).toContain('No changes yet.');

    setValue(field('weekly-volunteer'), '30');
    await save();
    const saved = put();
    saved.flush({
      ...saved.request.body,
      changedBy: 'Synthetic Admin',
      changedAt: '2026-12-23T10:05:00Z',
    });
    await settle();
    http()
      .expectOne(HISTORY)
      .flush([
        {
          limit: 'WEEKLY_VOLUNTEER',
          oldValue: 24,
          newValue: 30,
          changedBy: 'Synthetic Admin',
          changedAt: '2026-12-23T10:05:00Z',
        },
      ]);
    fixture.detectChanges();
    expect(
      Array.from(page.querySelectorAll('#hour-limits-history li span'), (line) => line.textContent),
    ).toEqual([
      'Volunteers, per week: 24\u00a0h to 30\u00a0h',
      'Synthetic Admin, 23 December 2026, 10:05',
    ]);
  });

  it.each([
    ['VOLUNTEER_SHIFT_LIMIT', 'Volunteers, shift shorter than'],
    ['REST_AFTER_SHORT_SHIFT', 'Rest after a shift under 12\u00a0h, and any volunteer shift'],
    ['REST_AFTER_DAY_SHIFT', 'Professionals, rest after a day shift of 12\u00a0h or more'],
    ['REST_AFTER_NIGHT_SHIFT', 'Professionals, rest after a night shift of 12\u00a0h or more'],
    ['REST_AFTER_FULL_DAY_SHIFT', 'Professionals, rest after a 24\u00a0h shift'],
  ])('TC-SCRUM-203-05, 07 names %s in the history as "%s"', (limit, name) => {
    page.querySelector<HTMLButtonElement>('.history-toggle')!.click();
    http()
      .expectOne(HISTORY)
      .flush([
        {
          limit,
          oldValue: 11,
          newValue: 12,
          changedBy: 'Synthetic Admin',
          changedAt: '2026-12-30T10:05:00Z',
        },
      ]);
    fixture.detectChanges();
    expect(page.querySelector('#hour-limits-history li span')?.textContent).toBe(
      `${name}: 11\u00a0h to 12\u00a0h`,
    );
  });

  it('says when the history could not be loaded', () => {
    page.querySelector<HTMLButtonElement>('.history-toggle')!.click();
    fixture.detectChanges();
    const history = () => page.querySelector('#hour-limits-history')!.textContent!.trim();
    expect(history()).toBe('Loading…');
    expect(page.querySelector('#hour-limits-history output')).not.toBeNull(); // Announced (TC-SCRUM-189-14)
    http().expectOne(HISTORY).flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')?.textContent).toBe(
      'Could not load the history. Escala is not answering. Try again in a moment.',
    );

    page.querySelector<HTMLButtonElement>('app-load-error button')!.click();
    fixture.detectChanges();
    expect(history()).toBe('Loading…');
    http().expectOne(HISTORY).flush([]);
    fixture.detectChanges();
    expect(history()).toBe('No changes yet.');
  });
});
