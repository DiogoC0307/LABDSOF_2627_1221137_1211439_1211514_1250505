import { ComponentFixture, TestBed } from '@angular/core/testing';
import { http, setValue, signInAs, testProviders } from '../testing/test-support';
import { CorpsSettings } from './corps-settings';

const LIMITS = '/api/v1/hour-limits';
const HISTORY = '/api/v1/hour-limits/history';

/** The hour limits on the Settings page (SCRUM-177), with the page's own button. */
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
        weeklyHours: { professional: 40, volunteer: 24 },
        extraHours: { professional: 10, volunteer: 8 },
        changedBy: null,
        changedAt: null,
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
  const section = () => page.querySelector<HTMLElement>('app-hour-limits')!;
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
    const shown = Array.from(page.querySelectorAll('fieldset'), (group) => [
      group.querySelector('legend')!.textContent,
      ...Array.from(
        group.querySelectorAll('input'),
        (input) => `${input.labels![0].textContent} ${input.value}`,
      ),
    ]);
    expect(shown).toEqual([
      ['Volunteers', 'Per week 24', 'Extra per week 8'],
      ['Professionals', 'Per week 40', 'Extra per week 10'],
    ]);
    expect(section().textContent).toContain(
      'Whole hours, from 1 to 168. The next check uses the new weekly limits.',
    );
    expect(section().querySelector('.changed')?.textContent).toBe('Not changed yet.');

    setValue(field('weekly-volunteer'), ' 30 ');
    await save();
    const saved = put();
    expect(saved.request.body).toEqual({
      weeklyHours: { professional: 40, volunteer: 30 },
      extraHours: { professional: 10, volunteer: 8 },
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
