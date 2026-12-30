import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { http, setValue, signInAs, testProviders } from '../testing/test-support';
import { CorpsSettings } from './corps-settings';

const APPROVAL = '/api/v1/corps-settings';
const LIMITS = '/api/v1/hour-limits';
const LIMITS_NOW = {
  weeklyHours: { professional: 40, volunteer: 24 },
  extraHours: { professional: 10, volunteer: 8 },
  volunteerShift: { shorterThan: 12 },
  minimumRest: { afterShortShift: 11, afterDayShift: 24, afterNightShift: 48, afterFullDayShift: 72 },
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
      'The hour limits and the minimum rest were saved, but the approval setting was not. Try again.',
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

  it('TC-SCRUM-182-37 "Who may approve" has the ranks in words, as in Members', () => {
    render({ approvalRequired: true, approvingRank: 'SUB_CHIEF' });
    const rank = page.querySelector<HTMLSelectElement>('#approvingRank')!;
    expect(Array.from(rank.options, (option) => option.text.trim())).toEqual([
      'Any supervisor',
      'Cadet',
      'Trainee',
      'Firefighter, 3rd class',
      'Firefighter, 2nd class',
      'Firefighter, 1st class',
      'Sub-chief',
      'Chief',
      'Officer',
      'Commander',
    ]);
    expect(rank.value).toBe('SUB_CHIEF');
    expect(page.querySelector(`#${rank.getAttribute('aria-describedby')}`)?.textContent).toBe(
      'With a rank, only supervisors of that rank or above.',
    );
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
      http().expectOne(APPROVAL).flush({ approvalRequired: false, approvingRank: null });
      http().expectOne(LIMITS).flush(LIMITS_NOW);
      fixture.detectChanges();
      expect(page.textContent).not.toContain('Loading…');
      expect(toggle()).not.toBeNull();
      expect(page.querySelector('#weekly-volunteer')).not.toBeNull();
      expect(saveButton()).not.toBeNull();
    });

    it('only the part that did not come is asked again, and what was written in the other stays', () => {
      open();
      http().expectOne(APPROVAL).flush({ approvalRequired: false, approvingRank: null });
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
      setValue(page.querySelector<HTMLInputElement>('#overloadMinimum')!, '0');
      await save();
      expect(document.activeElement?.id).toBe('overloadMinimum');
    } finally {
      page.remove();
    }
  });
});
