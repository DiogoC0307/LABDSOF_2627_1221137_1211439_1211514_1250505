import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { http, setValue, signInAs, testProviders } from '../testing/test-support';
import { CorpsSettings } from './corps-settings';

const APPROVAL = '/api/v1/corps-settings';
const LIMITS = '/api/v1/hour-limits';
const LIMITS_NOW = {
  weeklyHours: { professional: 40, volunteer: 24 },
  extraHours: { professional: 10, volunteer: 8 },
  changedBy: null,
  changedAt: null,
};

/** The admin's settings: the supervisor's approval of swaps and covers (SCRUM-74) and one button for all (SCRUM-177). */
describe('Corps settings', () => {
  let fixture: ComponentFixture<CorpsSettings>;
  let page: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    signInAs('ADMIN');
    await TestBed.configureTestingModule({
      imports: [CorpsSettings],
      providers: testProviders,
    }).compileComponents();
  });

  afterEach(() => {
    http().verify();
    localStorage.clear();
  });

  function render(approval: object = { approvalRequired: false, approvingRank: null }): void {
    fixture = TestBed.createComponent(CorpsSettings);
    page = fixture.nativeElement;
    fixture.detectChanges();
    http().expectOne(APPROVAL).flush(approval);
    http().expectOne(LIMITS).flush(LIMITS_NOW);
    fixture.detectChanges();
  }

  const toggle = () => page.querySelector<HTMLButtonElement>('[role="switch"]')!;
  const alert = () => page.querySelector('[role="alert"]')?.textContent?.trim();
  const status = () => page.querySelector('output')?.textContent?.trim();
  const put = (url: string) =>
    http().expectOne((request) => request.method === 'PUT' && request.url === url);

  async function settle(): Promise<void> {
    await new Promise((done) => setTimeout(done)); // the page saves with promises
    fixture.detectChanges();
  }

  async function save(): Promise<void> {
    page.querySelector<HTMLButtonElement>('button.save')!.click();
    await settle();
  }

  it('shows the switch off by default, labelled, and turns approval on with an approving rank', async () => {
    render();
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(
      page.querySelector(`#${toggle().getAttribute('aria-labelledby')}`)?.textContent?.trim(),
    ).toBe('Supervisor approves swaps and covers');
    expect(page.querySelector('#approval-hint')?.textContent).toContain(
      'Off: changes apply at once',
    );
    expect(page.querySelector('select[name="approvingRank"]')).toBeNull();

    toggle().click();
    fixture.detectChanges();
    expect(page.querySelector('#approval-hint')?.textContent).toContain(
      'On: nothing changes until a supervisor approves.',
    );
    const rank = page.querySelector<HTMLSelectElement>('select[name="approvingRank"]')!;
    expect(page.querySelector(`label[for="${rank.id}"]`)?.textContent).toContain('Who may approve');
    expect(rank.selectedOptions[0].textContent).toContain('Any supervisor');
    setValue(rank, 'FIREFIGHTER_1ST_CLASS');
    await save();

    const saved = put(APPROVAL);
    expect(saved.request.body).toEqual({
      approvalRequired: true,
      approvingRank: 'FIREFIGHTER_1ST_CLASS',
      overloadMultiple: 2,
      overloadMinimum: 3,
      certificationWarningDays: 30,
    });
    saved.flush({ ...saved.request.body, updatedAt: '2026-12-23T23:30:00Z' });
    await settle();
    expect(status()).toBe('Saved.');
    expect(page.querySelector('.changed')?.textContent).toBe('Changed on 23 December 2026');

    // hidden again when the approval is turned off
    toggle().click();
    fixture.detectChanges();
    expect(page.querySelector('select[name="approvingRank"]')).toBeNull();
    expect(status()).toBe('');
  });

  it('says when the settings could not be saved, and tries again with the same choice', async () => {
    render();
    toggle().click();
    await save();
    put(APPROVAL).flush(null, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(alert()).toBe('Could not save the settings. Try again.');
    expect(toggle().getAttribute('aria-checked')).toBe('true');

    await save();
    expect(alert()).toBeUndefined();
    put(APPROVAL).flush({ approvalRequired: true, approvingRank: null });
    await settle();
    expect(status()).toBe('Saved.');
  });

  it('TC-SCRUM-177-01 saves the hour limits first, then the approval, with one button', async () => {
    render();
    toggle().click();
    setValue(page.querySelector<HTMLInputElement>('#weekly-volunteer')!, '30');
    await save();

    const limits = put(LIMITS);
    limits.flush({ ...LIMITS_NOW, ...limits.request.body });
    await settle();
    expect(status()).toBe('');
    put(APPROVAL).flush(null, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(alert()).toBe(
      'The hour limits were saved, but the approval setting was not. Try again.',
    );

    // only what is still not saved is sent again
    await save();
    http().expectNone((request) => request.method === 'PUT' && request.url === LIMITS);
    put(APPROVAL).flush({ approvalRequired: true, approvingRank: null });
    await settle();
    expect(status()).toBe('Saved.');
  });

  it('TC-SCRUM-177-03 saves nothing, not even the approval, when an hour limit is wrong', async () => {
    render();
    toggle().click();
    setValue(page.querySelector<HTMLInputElement>('#weekly-volunteer')!, '169');
    await save();
    http().expectNone((request) => request.method === 'PUT');
    expect(status()).toBe('');
  });

  it('SCRUM-83 shows when a member covering often is warned about, labelled, and saves a change', async () => {
    render({ approvalRequired: false, approvingRank: null, overloadMultiple: 2, overloadMinimum: 3 });
    const times = page.querySelector<HTMLInputElement>('#overloadMultiple')!;
    const minimum = page.querySelector<HTMLInputElement>('#overloadMinimum')!;
    expect(page.querySelector('label[for="overloadMultiple"]')?.textContent).toContain('Times the average');
    expect(page.querySelector('label[for="overloadMinimum"]')?.textContent).toContain('At least');
    expect(times.value).toBe('2');
    expect(minimum.value).toBe('3');
    expect(times.getAttribute('aria-describedby')).toBe('overload-hint');

    setValue(times, '2,5');
    setValue(minimum, '4');
    await save();
    const saved = put(APPROVAL);
    expect(saved.request.body).toEqual({
      approvalRequired: false,
      approvingRank: null,
      overloadMultiple: 2.5,
      overloadMinimum: 4,
      certificationWarningDays: 30,
    });
    saved.flush({ ...saved.request.body, updatedAt: '2026-12-26T10:00:00Z' });
    await settle();
    expect(status()).toBe('Saved.');
  });

  it.each([
    ['0.5', '3', 'Write a number from 1 to 10, with one decimal at most.'],
    ['2.55', '3', 'Write a number from 1 to 10, with one decimal at most.'],
    ['2', '0', 'Write a whole number from 1 to 31.'],
    ['2', '3.5', 'Write a whole number from 1 to 31.'],
  ])('SCRUM-83 refuses %s times and %s covers under the field, and saves nothing', async (times, minimum, error) => {
    render({ approvalRequired: false, approvingRank: null, overloadMultiple: 2, overloadMinimum: 3 });
    setValue(page.querySelector<HTMLInputElement>('#overloadMultiple')!, times);
    setValue(page.querySelector<HTMLInputElement>('#overloadMinimum')!, minimum);
    await save();

    http().expectNone((request) => request.method === 'PUT');
    const field = times === '2' ? 'overloadMinimum' : 'overloadMultiple';
    expect(page.querySelector(`#${field}-error`)?.textContent?.trim()).toBe(error);
    expect(page.querySelector(`#${field}`)?.getAttribute('aria-invalid')).toBe('true');
    expect(page.querySelector(`#${field}`)?.getAttribute('aria-describedby')).toBe(`${field}-error overload-hint`);
  });

  it('SCRUM-81 shows how early a certification to renew is listed, labelled, and saves a change', async () => {
    render({ approvalRequired: false, approvingRank: null, certificationWarningDays: 30 });
    const days = page.querySelector<HTMLInputElement>('#certificationWarningDays')!;
    expect(page.querySelector('label[for="certificationWarningDays"]')?.textContent).toContain('Days before');
    expect(days.value).toBe('30');
    expect(days.getAttribute('aria-describedby')).toBe('certifications-hint');

    // nothing changed: nothing is sent
    await save();
    http().expectNone((request) => request.method === 'PUT');

    setValue(days, '45');
    await save();
    const saved = put(APPROVAL);
    expect(saved.request.body).toEqual({
      approvalRequired: false,
      approvingRank: null,
      overloadMultiple: 2,
      overloadMinimum: 3,
      certificationWarningDays: 45,
    });
    saved.flush({ ...saved.request.body, updatedAt: '2026-12-26T10:00:00Z' });
    await settle();
    expect(status()).toBe('Saved.');
  });

  it.each(['0', '366', '7.5', 'thirty'])('SCRUM-81 refuses %s days under the field, and saves nothing', async (value) => {
    render();
    const days = page.querySelector<HTMLInputElement>('#certificationWarningDays')!;
    setValue(days, value);
    await save();

    http().expectNone((request) => request.method === 'PUT');
    expect(page.querySelector('#certificationWarningDays-error')?.textContent?.trim()).toBe(
      'Write a whole number of days from 1 to 365.',
    );
    expect(days.getAttribute('aria-invalid')).toBe('true');

    // typing again clears the message
    setValue(days, '30');
    fixture.detectChanges();
    expect(page.querySelector('#certificationWarningDays-error')).toBeNull();
  });

  it.each([
    ['MEMBER', '/'],
    ['SUPERVISOR', '/'],
    ['ADMIN', '/settings'],
  ])('TC-SCRUM-177-04 only the admin opens the page: %s goes to %s', async (role, url) => {
    signInAs(role);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/settings');
    expect(router.url).toBe(url);
  });

  it('says when the settings could not be loaded, and has nothing to save', () => {
    fixture = TestBed.createComponent(CorpsSettings);
    page = fixture.nativeElement;
    fixture.detectChanges();
    http().expectOne(APPROVAL).flush(null, { status: 500, statusText: 'Server Error' });
    http().expectOne(LIMITS).flush(null, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(alert()).toBe('Could not load the settings.');
    expect(page.querySelector<HTMLButtonElement>('button.save')!.disabled).toBe(true);
  });
});
