import { ComponentFixture, TestBed } from '@angular/core/testing';
import { http, setValue, signInAs, testProviders } from '../testing/test-support';
import { CorpsSettings } from './corps-settings';

const LIMITS = '/api/v1/hour-limits';
const HISTORY = '/api/v1/hour-limits/history';
const OTHER_HISTORY = '/api/v1/corps-settings/history';
const DEFAULTS = {
  weeklyHours: { professional: 40, volunteer: 24 },
  extraHours: { professional: 10, volunteer: 8 },
  volunteerShift: { shorterThan: 12 },
  minimumRest: {
    afterVolunteerShift: 11,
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
      .flush({ approvalRequired: false, adminsApprove: false, approvingRanks: [] });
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
    http().match(({ url }) => url === HISTORY || url === OTHER_HISTORY); // Read when the page opens and after each save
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
      [
        'Volunteers',
        'Maximum shift hours 12',
        'Maximum weekly hours 24',
        'Maximum weekly extra hours 8',
      ],
      ['Professionals', 'Maximum weekly hours 40', 'Maximum weekly extra hours 10'],
    ]);

    setValue(field('weekly-volunteer'), ' 30 ');
    await save();
    const saved = put();
    expect(saved.request.body).toEqual({
      ...DEFAULTS,
      weeklyHours: { professional: 40, volunteer: 30 },
    });
    saved.flush(saved.request.body);
    await settle();
    expect(page.querySelector('output')?.textContent?.trim()).toBe('Saved.');
  });

  it('TC-SCRUM-203-01, 02 shows the five rests with their names, and saves a changed one', async () => {
    const rest = section('minimum-rest');
    expect(rest.querySelector('h2')?.textContent.trim()).toBe('Minimum rest');
    expect(
      Array.from(rest.querySelectorAll('input'), (input) => [
        input.closest('fieldset')!.querySelector('legend')?.textContent,
        input.labels![0].textContent,
        input.value,
      ]),
    ).toEqual([
      ['Volunteers', 'Required before next shift', '11'],
      ['Professionals', 'Required after less than 12\u00a0h', '11'],
      ['Professionals', 'Required after 12\u00a0h or more, day shift', '24'],
      ['Professionals', 'Required after 12\u00a0h or more, night shift', '48'],
      ['Professionals', 'Required after 24\u00a0h or more', '72'],
    ]);
    const said = () =>
      Array.from(rest.querySelectorAll('fieldset > p'), (text) => text.textContent);
    expect(said()).toEqual(['Volunteers can have shifts of less than 12\u00a0h.']);
    setValue(field('volunteer-shift'), '10');
    fixture.detectChanges();
    expect(said()[0]).toBe('Volunteers can have shifts of less than 10\u00a0h.');
    setValue(field('volunteer-shift'), '12');

    setValue(field('rest-day-shift'), '36');
    await save();
    const saved = put();
    expect(saved.request.body).toEqual({
      ...DEFAULTS,
      minimumRest: { ...DEFAULTS.minimumRest, afterDayShift: 36 },
    });
    saved.flush(saved.request.body);
    await settle();
    expect(page.querySelector('output')?.textContent?.trim()).toBe('Saved.');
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
      setValue(field('rest-volunteer-shift'), rest);
      setValue(field('rest-short-shift'), rest);
      setValue(field('volunteer-shift'), shift);
      await save();
      const saved = put();
      expect(saved.request.body.minimumRest.afterVolunteerShift).toBe(Number(rest));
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
    http().expectOne(HISTORY).flush([]);
    http().expectOne(OTHER_HISTORY).flush([]);
    fixture.detectChanges();
    expect(section('settings-history').querySelector('p')?.textContent).toBe('No changes yet');

    setValue(field('weekly-volunteer'), '30');
    await save();
    const saved = put();
    saved.flush(saved.request.body);
    await settle();
    const change = (limit: string, oldValue: number, newValue: number, changedAt: string) => ({
      limit,
      oldValue,
      newValue,
      changedBy: 'Synthetic Admin',
      changedAt,
    });
    const together = '2027-06-30T23:30:00Z'; // 00:30 on 1 July in Lisbon
    http()
      .expectOne(HISTORY)
      .flush([
        change('EXTRA_VOLUNTEER', 8, 6, together),
        change('WEEKLY_VOLUNTEER', 24, 30, together),
        change('WEEKLY_VOLUNTEER', 20, 24, '2026-12-23T10:05:00Z'),
      ]);
    const setting = (name: string, oldValue: string, newValue: string) => ({
      setting: name,
      oldValue,
      newValue,
      changedBy: 'Synthetic Admin',
      changedAt: '2027-06-30T23:30:01Z', // Sent right after the limits, by the same "Save changes"
    });
    http()
      .expectOne(OTHER_HISTORY)
      .flush([
        setting('APPROVAL_REQUIRED', 'false', 'true'),
        setting('APPROVING_ROLES', 'ADMIN,CHIEF', 'CHIEF,OFFICER'),
        setting('OVERLOAD_MULTIPLE', '2.0', '2.5'),
        setting('OVERLOAD_MINIMUM', '3', '4'),
        setting('CERTIFICATION_WARNING_DAYS', '30', '45'),
        setting('COVER_ALERT_WAIT_MINUTES', '0', '15'),
      ]);
    fixture.detectChanges();
    const saves = Array.from(page.querySelectorAll('#settings-history-list > li'), (item) => [
      item.querySelector('h3')!.textContent,
      item.querySelector('p')!.textContent,
      ...Array.from(item.querySelectorAll('li'), (line) => line.textContent.trim()),
    ]);
    expect(saves).toEqual([
      [
        '1 July 2027 at 00:30',
        'Synthetic Admin',
        'Supervisor approval: Off to On',
        'Who can approve: Officer added, Admin removed',
        'Cover warnings, times the average: 2 to 2.5',
        'Cover warnings, times allowed without warnings: 2 to 3',
        'Certification warning, days before expiration: 30 to 45',
        'Alert that nobody can cover, minutes to wait: 0 to 15',
        'Volunteers, maximum weekly extra hours: 8\u00a0h to 6\u00a0h',
        'Volunteers, maximum weekly hours: 24\u00a0h to 30\u00a0h',
      ],
      [
        '23 December 2026 at 10:05',
        'Synthetic Admin',
        'Volunteers, maximum weekly hours: 20\u00a0h to 24\u00a0h',
      ],
    ]);
  });

  it('SCRUM-203 says the limits in red as soon as a number is out of them, and not for an empty box', () => {
    setValue(field('volunteer-shift'), '25');
    fixture.detectChanges();
    expect(errorOf('volunteer-shift')).toBe('Use a number from 1 to 24.');

    setValue(field('volunteer-shift'), '');
    fixture.detectChanges();
    expect(errorOf('volunteer-shift')).toBeUndefined();
    expect(page.querySelector('#volunteer-shift-note')?.textContent).toBe(
      'A shift must be shorter than this.',
    );
  });

  it.each([
    ['VOLUNTEER_SHIFT_LIMIT', 'Volunteers, maximum shift hours'],
    ['REST_AFTER_VOLUNTEER_SHIFT', 'Volunteers, rest before next shift'],
    ['REST_AFTER_SHORT_SHIFT', 'Professionals, rest after less than 12\u00a0h'],
    ['REST_AFTER_DAY_SHIFT', 'Professionals, rest after a day shift of 12\u00a0h or more'],
    ['REST_AFTER_NIGHT_SHIFT', 'Professionals, rest after a night shift of 12\u00a0h or more'],
    ['REST_AFTER_FULL_DAY_SHIFT', 'Professionals, rest after 24\u00a0h or more'],
  ])('TC-SCRUM-203-05, 07 names %s in the history as "%s"', (limit, name) => {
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
    http().expectOne(OTHER_HISTORY).flush([]);
    fixture.detectChanges();
    expect(page.querySelector('#settings-history-list li li')?.textContent.trim()).toBe(
      `${name}: 11\u00a0h to 12\u00a0h`,
    );
  });

  it('says when the history could not be loaded', () => {
    http().expectOne(OTHER_HISTORY).flush([]);
    http().expectOne(HISTORY).flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(section('settings-history').querySelector('[role="alert"]')?.textContent).toBe(
      'Could not load the changes. Escala is not answering. Try again in a moment.',
    );

    page.querySelector<HTMLButtonElement>('app-load-error button')!.click();
    http().expectOne(HISTORY).flush([]);
    http().expectOne(OTHER_HISTORY).flush([]);
    fixture.detectChanges();
    expect(section('settings-history').querySelector('p')?.textContent).toBe('No changes yet');
    expect(document.activeElement).toBe(page.querySelector('h1'));
  });

  it('SCRUM-203 the changes close and open again, and the focus stays on their button', async () => {
    const [panel, hide, show] = ['#settings-history', '.hide', '.show'].map((each) =>
      page.querySelector<HTMLElement>(each)!,
    );
    hide.click();
    await settle();
    expect(panel.inert).toBe(true);
    expect(document.activeElement).toBe(show);
    show.click();
    await settle();
    expect(panel.inert).toBe(false);
    expect(document.activeElement).toBe(hide);
  });
});
