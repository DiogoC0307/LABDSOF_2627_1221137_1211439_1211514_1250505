import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { http, setValue, signInAs, testProviders } from '../testing/test-support';
import { CorpsSettings } from './corps-settings';

const APPROVAL = '/api/v1/corps-settings';
const LIMITS = '/api/v1/hour-limits';
const HISTORY = /history$/;
const LIMITS_NOW = {
  weeklyHours: { professional: 40, volunteer: 24 },
  extraHours: { professional: 10, volunteer: 8 },
  volunteerShift: { shorterThan: 12 },
  minimumRest: { afterVolunteerShift: 11, afterShortShift: 11, afterDayShift: 24, afterNightShift: 48, afterFullDayShift: 72 },
  changedBy: null,
  changedAt: null,
  minimumRestChangedBy: null,
  minimumRestChangedAt: null,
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
    http().match(({ url }) => HISTORY.test(url)); // hour-limits.spec.ts tests it
    http().verify();
    localStorage.clear();
  });

  function render(approval: object = { approvalRequired: false, adminsApprove: false, approvingRanks: [] }): void {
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

  const nameOf = (field: HTMLInputElement) => field.labels![0].textContent;
  const roles = () =>
    Array.from(page.querySelectorAll('app-approving-roles li'), (item) => item.textContent.trim());
  const options = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));

  async function addRole(name: string): Promise<void> {
    page.querySelector<HTMLButtonElement>('.add-role')!.click();
    await settle();
    options()
      .find((option) => option.textContent.trim() === name)!
      .click();
    await settle();
  }

  async function save(): Promise<void> {
    page.querySelector<HTMLButtonElement>('button.save')!.click();
    await settle();
  }

  it('shows the switch off by default, labelled, and turns approval on with more roles that may approve', async () => {
    render();
    expect(toggle().getAttribute('aria-checked')).toBe('false');
    expect(
      page.querySelector(`#${toggle().getAttribute('aria-labelledby')}`)?.textContent?.trim(),
    ).toBe('Supervisor can approve swaps and covers');
    expect(page.querySelector('#approval-hint')?.textContent).toContain(
      'Changes are applied immediately. The supervisor is notified.',
    );
    expect(page.querySelector('app-approving-roles')).toBeNull();

    toggle().click();
    fixture.detectChanges();
    expect(page.querySelector('#approval-hint')?.textContent).toContain(
      'Changes wait until someone with one of these roles approves them.',
    );
    expect(roles()).toEqual(['Supervisor']);
    await addRole('Chief');
    await addRole('Admin');
    expect(roles()).toEqual(['Supervisor', 'Admin', 'Chief']);
    await save();

    const saved = put(APPROVAL);
    expect(saved.request.body).toEqual({
      approvalRequired: true,
      adminsApprove: true,
      approvingRanks: ['CHIEF'],
      overloadMultiple: 2,
      overloadMinimum: 3,
      certificationWarningDays: 30,
      coverAlertWaitMinutes: 0,
    });
    saved.flush({ ...saved.request.body, updatedAt: '2026-12-23T23:30:00Z' });
    await settle();
    expect(status()).toBe('Saved.');

    // hidden again when the approval is turned off
    toggle().click();
    fixture.detectChanges();
    expect(page.querySelector('app-approving-roles')).toBeNull();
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
    put(APPROVAL).flush({ approvalRequired: true, adminsApprove: false, approvingRanks: [] });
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
      'The hour limits and the minimum rest were saved, but the approval setting was not. Try again.',
    );

    // only what is still not saved is sent again
    await save();
    http().expectNone((request) => request.method === 'PUT' && request.url === LIMITS);
    put(APPROVAL).flush({ approvalRequired: true, adminsApprove: false, approvingRanks: [] });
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

  it('TC-SCRUM-203-03, 07 saves nothing when a minimum rest or the volunteer shift limit is wrong', async () => {
    render();
    toggle().click();
    for (const [id, value] of [
      ['rest-night-shift', '73'],
      ['volunteer-shift', '25'],
    ]) {
      setValue(page.querySelector<HTMLInputElement>(`#${id}`)!, value);
      await save();
      http().expectNone((request) => request.method === 'PUT');
      expect(status()).toBe('');
      setValue(page.querySelector<HTMLInputElement>(`#${id}`)!, '12');
    }
  });

  it('SCRUM-83 shows when a member covering often is warned about, labelled, and saves a change', async () => {
    render({ approvalRequired: false, adminsApprove: false, approvingRanks: [], overloadMultiple: 2, overloadMinimum: 3 });
    const times = page.querySelector<HTMLInputElement>('#overloadMultiple')!;
    const allowed = page.querySelector<HTMLInputElement>('#overloadAllowed')!;
    expect(nameOf(times)).toBe('Warn at times the average');
    expect(nameOf(allowed)).toBe('Allow up to times without warnings');
    expect(times.value).toBe('2');
    expect(allowed.value).toBe('2'); // The third one warns

    setValue(times, '2,5');
    setValue(allowed, '3');
    await save();
    const saved = put(APPROVAL);
    expect(saved.request.body).toEqual({
      approvalRequired: false,
      adminsApprove: false,
      approvingRanks: [],
      overloadMultiple: 2.5,
      overloadMinimum: 4,
      certificationWarningDays: 30,
      coverAlertWaitMinutes: 0,
    });
    saved.flush({ ...saved.request.body, updatedAt: '2026-12-26T10:00:00Z' });
    await settle();
    expect(status()).toBe('Saved.');
  });

  it.each([
    ['0.5', '3', 'Write a number from 1 to 10, with one decimal at most.'],
    ['2.55', '3', 'Write a number from 1 to 10, with one decimal at most.'],
    ['2', '31', 'Write a whole number from 0 to 30.'],
    ['2', '3.5', 'Write a whole number from 0 to 30.'],
  ])('SCRUM-83 refuses %s times and %s covers under the field, and saves nothing', async (times, allowed, error) => {
    render({ approvalRequired: false, adminsApprove: false, approvingRanks: [], overloadMultiple: 2, overloadMinimum: 3 });
    setValue(page.querySelector<HTMLInputElement>('#overloadMultiple')!, times);
    setValue(page.querySelector<HTMLInputElement>('#overloadAllowed')!, allowed);
    await save();

    http().expectNone((request) => request.method === 'PUT');
    const field = times === '2' ? 'overloadAllowed' : 'overloadMultiple';
    expect(page.querySelector(`#${field}-error`)?.textContent?.trim()).toBe(error);
    expect(page.querySelector(`#${field}`)?.getAttribute('aria-invalid')).toBe('true');
    expect(page.querySelector(`#${field}`)?.getAttribute('aria-describedby')).toBe(`${field}-error`);
  });

  it('SCRUM-81 shows how early a certification to renew is listed, labelled, and saves a change', async () => {
    render({ approvalRequired: false, adminsApprove: false, approvingRanks: [], certificationWarningDays: 30 });
    const days = page.querySelector<HTMLInputElement>('#certificationWarningDays')!;
    expect(nameOf(days)).toBe('Warn days before expiration');
    expect(days.value).toBe('30');

    // nothing changed: nothing is sent
    await save();
    http().expectNone((request) => request.method === 'PUT');

    setValue(days, '45');
    await save();
    const saved = put(APPROVAL);
    expect(saved.request.body).toEqual({
      approvalRequired: false,
      adminsApprove: false,
      approvingRanks: [],
      overloadMultiple: 2,
      overloadMinimum: 3,
      certificationWarningDays: 45,
      coverAlertWaitMinutes: 0,
    });
    saved.flush({ ...saved.request.body, updatedAt: '2026-12-26T10:00:00Z' });
    await settle();
    expect(status()).toBe('Saved.');
  });

  it.each([
    ['0', '15'],
    ['30', '0'],
    ['0', '120'],
  ])('TC-SCRUM-86-01 changes the wait before the alert from %s to %s minutes', async (before, after) => {
    render({ approvalRequired: false, coverAlertWaitMinutes: Number(before) });
    const wait = page.querySelector<HTMLInputElement>('#coverAlertWaitMinutes')!;
    expect(page.querySelector('label[for="coverAlertWaitMinutes"]')?.textContent).toBe(
      'Wait minutes before alerting that nobody can cover',
    );
    expect(wait.value).toBe(before);
    setValue(wait, after);
    await save();
    const saved = put(APPROVAL);
    expect(saved.request.body).toMatchObject({ coverAlertWaitMinutes: Number(after) });
    saved.flush(saved.request.body);
    await settle();
    expect(status()).toBe('Saved.');
  });

  it.each(['121', '1.5', '-1', ''])('TC-SCRUM-86-01 refuses a wait of "%s" minutes, and saves nothing', async (value) => {
    render();
    const wait = page.querySelector<HTMLInputElement>('#coverAlertWaitMinutes')!;
    setValue(wait, value);
    await save();
    http().expectNone((request) => request.method === 'PUT');
    expect(page.querySelector('#coverAlertWaitMinutes-error')?.textContent?.trim()).toBe(
      'Write a whole number of minutes from 0 to 120.',
    );
    expect(wait.getAttribute('aria-describedby')).toBe('coverAlertWaitMinutes-error');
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

  it('SCRUM-203 offers the roles not added yet, in words, and removes one', async () => {
    render({ approvalRequired: true, adminsApprove: true, approvingRanks: ['SUB_CHIEF', 'OFFICER'] });
    expect(roles()).toEqual(['Supervisor', 'Admin', 'Officer', 'Sub-chief']);
    page.querySelector<HTMLButtonElement>('.add-role')!.click();
    await settle();
    expect(options().map((option) => option.textContent.trim())).toEqual([
      'Commander',
      'Chief',
      'Firefighter, 1st class',
      'Firefighter, 2nd class',
      'Firefighter, 3rd class',
      'Trainee',
      'Cadet',
    ]);

    page.querySelector<HTMLButtonElement>('[aria-label="Remove Officer"]')!.click();
    await settle();
    expect(roles()).toEqual(['Supervisor', 'Admin', 'Sub-chief']);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove Sub-chief');
    await save();
    const saved = put(APPROVAL);
    expect(saved.request.body).toMatchObject({ adminsApprove: true, approvingRanks: ['SUB_CHIEF'] });
    saved.flush(saved.request.body);
  });

  describe('TC-SCRUM-182-38 while it loads, and when it does not', () => {
    const fail = (url: string, status: number) =>
      status === 0
        ? http().expectOne(url).error(new ProgressEvent('error'))
        : http().expectOne(url).flush(null, { status, statusText: 'Failed' });
    const saveButton = () => page.querySelector<HTMLButtonElement>('button.save');

    function open(): void {
      fixture = TestBed.createComponent(CorpsSettings);
      page = fixture.nativeElement;
      document.body.append(page);
      fixture.detectChanges();
    }

    function tryAgain(): void {
      const button = page.querySelector<HTMLButtonElement>('app-load-error button')!;
      expect(button.textContent?.trim()).toBe('Try again');
      button.click();
      fixture.detectChanges();
    }

    afterEach(() => page.remove());

    it.each([
      [500, 'Escala is not answering. Try again in a moment.'],
      [0, 'There is no network. Check it, then try again.'],
    ])('says "Loading…", then why it did not load (%i), has nothing to save, and tries again', (status_, why) => {
      open();
      expect(status()).toBe('Loading…');
      expect(saveButton()).toBeNull();
      fail(APPROVAL, status_);
      fail(LIMITS, status_);
      fixture.detectChanges();
      expect(alert()).toBe(`Could not load the settings. ${why}`);
      expect(page.textContent).not.toContain('Loading…');
      expect(saveButton()).toBeNull();

      tryAgain();
      expect(alert()).toBeUndefined();
      expect(status()).toBe('Loading…');
      expect(document.activeElement).toBe(page.querySelector('h1'));
      http().expectOne(APPROVAL).flush({ approvalRequired: false, adminsApprove: false, approvingRanks: [] });
      http().expectOne(LIMITS).flush(LIMITS_NOW);
      fixture.detectChanges();
      expect(page.textContent).not.toContain('Loading…');
      expect(toggle()).not.toBeNull();
      expect(page.querySelector('#weekly-volunteer')).not.toBeNull();
      expect(saveButton()).not.toBeNull();
    });

    it('only the part that did not come is asked again, and what was written in the other stays', () => {
      open();
      http().expectOne(APPROVAL).flush({ approvalRequired: false, adminsApprove: false, approvingRanks: [] });
      fail(LIMITS, 503);
      fixture.detectChanges();
      expect(alert()).toBe('Could not load the hour limits and the minimum rest. Escala is not answering. Try again in a moment.');
      setValue(page.querySelector<HTMLInputElement>('#certificationWarningDays')!, '45');
      fixture.detectChanges();

      tryAgain();
      http().expectNone(APPROVAL);
      http().expectOne(LIMITS).flush(LIMITS_NOW);
      fixture.detectChanges();
      expect(alert()).toBeUndefined();
      expect(page.querySelector<HTMLInputElement>('#certificationWarningDays')!.value).toBe('45');
      expect(page.querySelector<HTMLInputElement>('#weekly-volunteer')!.value).toBe('24');
    });
  });

  it('TC-SCRUM-182-40 "Save changes" is off while it saves, but keeps the focus, and sends once', async () => {
    render();
    toggle().click();
    await save();
    const button = page.querySelector<HTMLButtonElement>('button.save')!;
    expect(button.disabled).toBe(false); // A disabled button loses the focus
    expect(button.getAttribute('aria-disabled')).toBe('true');
    await save();
    put(APPROVAL).flush(null, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(button.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('TC-SCRUM-182-40 "Save changes" with something wrong goes to the first field to correct', async () => {
    render();
    document.body.append(page);
    try {
      setValue(page.querySelector<HTMLInputElement>('#certificationWarningDays')!, '0');
      setValue(page.querySelector<HTMLInputElement>('#weekly-volunteer')!, '169');
      await save();
      expect(document.activeElement?.id).toBe('certificationWarningDays');
      setValue(page.querySelector<HTMLInputElement>('#overloadAllowed')!, '31');
      await save();
      expect(document.activeElement?.id).toBe('overloadAllowed');
    } finally {
      page.remove();
    }
  });
});
