import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from '../app';
import { flushNotificationRequests, http, setValue, signInAs, testProviders } from '../testing/test-support';
import { formatLisbon, lisbonToUtc } from './lisbon-time';

const period = {
  id: '64000000-0000-4000-8000-000000000001',
  startsAt: '2026-12-05T00:00:00Z',
  endsAt: '2026-12-08T00:00:00Z',
  source: 'FORM',
};

describe('Lisbon time', () => {
  it('turns a date and a time in Lisbon into an instant in UTC, in winter and in summer', () => {
    expect(lisbonToUtc('2026-12-05', '00:00')).toBe('2026-12-05T00:00:00.000Z');
    expect(lisbonToUtc('2027-07-01', '08:00')).toBe('2027-07-01T07:00:00.000Z');
    expect(lisbonToUtc('2027-03-28', '03:00')).toBe('2027-03-28T02:00:00.000Z');
  });

  it('shows an instant in Lisbon time', () => {
    expect(formatLisbon('2026-12-05T00:00:00Z')).toBe('2026-12-05 00:00');
    expect(formatLisbon('2027-07-01T07:00:00Z')).toBe('2027-07-01 08:00');
  });
});

/** Asked by the free-text part of the page (SCRUM-89); answered here so that every request is accounted for. */
const SETTINGS = '/api/v1/unavailability-messages/settings';

/** "When I can't": a member declares and removes their own unavailability (SCRUM-64). */
describe('Unavailability', () => {
  beforeEach(async () => {
    localStorage.clear();
    signInAs('MEMBER');
    await TestBed.configureTestingModule({
      imports: [App],
      providers: testProviders,
    }).compileComponents();
  });

  afterEach(() => {
    flushNotificationRequests();
    http().verify();
    localStorage.clear();
  });

  /** With AI off, as production has it: the page has only the form. */
  async function start(aiEnabled = false) {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/unavailability');
    fixture.detectChanges();
    http().expectOne(SETTINGS).flush({ aiEnabled });
    fixture.detectChanges();
    return fixture;
  }

  function page(fixture: ComponentFixture<App>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function field(fixture: ComponentFixture<App>, name: string): HTMLInputElement {
    return page(fixture).querySelector<HTMLInputElement>(`[name="${name}"]`)!;
  }

  async function fill(fixture: ComponentFixture<App>, values: Record<string, string>) {
    await fixture.whenStable();
    Object.entries(values).forEach(([name, value]) => setValue(field(fixture, name), value));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('TC-SCRUM-64-01 a member saves whole days from the 5th to the 7th of December and the period appears in "When I can\'t"', async () => {
    const fixture = await start();
    http().expectOne('/api/v1/unavailabilities').flush([]);
    fixture.detectChanges();
    expect(page(fixture).querySelector('h1')?.textContent).toContain("When I can't");
    await fill(fixture, { startDate: '2026-12-05', endDate: '2026-12-07' });

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    const post = http().expectOne({ method: 'POST', url: '/api/v1/unavailabilities' });
    expect(post.request.body).toEqual({ startsAt: '2026-12-05T00:00:00.000Z', endsAt: '2026-12-08T00:00:00.000Z' });
    post.flush(period, { status: 201, statusText: 'Created' });
    http().expectOne('/api/v1/unavailabilities').flush([period]);
    fixture.detectChanges();

    const item = page(fixture).querySelector(`[data-id="${period.id}"]`);
    expect(item?.querySelector('strong')?.textContent).toMatch(/^5 – 7 December/);
    expect(item?.textContent).toContain('All day');
  });

  it('TC-SCRUM-64-01 times are taken as Lisbon time and sent in UTC', async () => {
    const fixture = await start();
    http().expectOne('/api/v1/unavailabilities').flush([]);
    await fill(fixture, { startDate: '2027-07-01', startTime: '08:00', endDate: '2027-07-01', endTime: '20:00' });

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    const post = http().expectOne({ method: 'POST', url: '/api/v1/unavailabilities' });
    expect(post.request.body).toEqual({ startsAt: '2027-07-01T07:00:00.000Z', endsAt: '2027-07-01T19:00:00.000Z' });
    post.flush({ ...period, startsAt: '2027-07-01T07:00:00Z', endsAt: '2027-07-01T19:00:00Z' }, { status: 201, statusText: 'Created' });
    http().expectOne('/api/v1/unavailabilities').flush([]);
  });

  it('TC-SCRUM-64-02 an end date before the start date shows an error and nothing is sent', async () => {
    const fixture = await start();
    http().expectOne('/api/v1/unavailabilities').flush([]);
    await fill(fixture, { startDate: '2026-12-10', endDate: '2026-12-09' });

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    fixture.detectChanges();

    http().expectNone({ method: 'POST', url: '/api/v1/unavailabilities' });
    expect(page(fixture).querySelector('[data-field="endsAt"]')?.textContent).toContain('before the start');
  });

  it('TC-SCRUM-64-02 the errors the API answers are shown', async () => {
    const fixture = await start();
    http().expectOne('/api/v1/unavailabilities').flush([]);
    await fill(fixture, { startDate: '2026-11-01', endDate: '2026-11-02' });

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    http()
      .expectOne({ method: 'POST', url: '/api/v1/unavailabilities' })
      .flush({ status: 400, errors: [{ field: 'endsAt', code: 'in_the_past' }] }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(page(fixture).querySelector('[data-field="endsAt"]')?.textContent).toContain('already ended');
  });

  it('TC-SCRUM-158-04 two clicks on Save before the answer send one period; the button is disabled until the answer, then enabled again', async () => {
    const fixture = await start();
    http().expectOne('/api/v1/unavailabilities').flush([]);
    await fill(fixture, { startDate: '2026-12-05', endDate: '2026-12-07' });
    const save = page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!;

    save.click();
    save.click();
    fixture.detectChanges();

    const post = http().expectOne({ method: 'POST', url: '/api/v1/unavailabilities' });
    expect(save.getAttribute('aria-disabled')).toBe('true');
    post.flush({ status: 400, errors: [{ field: 'endsAt', code: 'in_the_past' }] }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(save.getAttribute('aria-disabled')).toBeNull();
  });

  it('TC-SCRUM-185-04 without dates, each day says what is missing, and the first one has the focus', async () => {
    const fixture = await start();
    http().expectOne('/api/v1/unavailabilities').flush([]);
    document.body.append(page(fixture));
    await fixture.whenStable();

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    await fixture.whenStable();

    for (const [name, error, words] of [
      ['startDate', 'startsAt', 'Choose the first day.'],
      ['endDate', 'endsAt', 'Choose the last day.'],
    ]) {
      expect(field(fixture, name).getAttribute('aria-invalid')).toBe('true');
      expect(field(fixture, name).getAttribute('aria-describedby')).toBe(`error-${error}`);
      expect(document.getElementById(`error-${error}`)?.textContent).toBe(words);
    }
    expect(document.activeElement).toBe(field(fixture, 'startDate'));
    http().expectNone({ method: 'POST', url: '/api/v1/unavailabilities' });
  });

  it('TC-SCRUM-185-04 a problem of no field (the server fails) is said over the button', async () => {
    const fixture = await start();
    http().expectOne('/api/v1/unavailabilities').flush([]);
    await fill(fixture, { startDate: '2026-12-05', endDate: '2026-12-07' });

    page(fixture).querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    http()
      .expectOne({ method: 'POST', url: '/api/v1/unavailabilities' })
      .flush('fail', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(page(fixture).querySelector('form [role="alert"]')?.textContent).toContain('not saved');
  });

  it('TC-SCRUM-185-01 with AI on the message is first and "Pick the dates myself" opens and closes the form', async () => {
    const fixture = await start(true);
    http().expectOne('/api/v1/unavailabilities').flush([]);
    document.body.append(page(fixture));
    await fixture.whenStable();
    const form = () => page(fixture).querySelector('form[aria-label="Unavailability"]');
    const byHand = page(fixture).querySelector<HTMLButtonElement>('button.by-hand')!;

    expect(page(fixture).querySelector('textarea')).not.toBeNull();
    expect(form()).toBeNull();
    expect(byHand.textContent?.trim()).toBe('Pick the dates myself');
    expect(byHand.getAttribute('aria-expanded')).toBe('false');

    byHand.click();
    await fixture.whenStable();
    expect(form()).not.toBeNull();
    expect(byHand.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(field(fixture, 'startDate'));

    byHand.click();
    await fixture.whenStable();
    expect(form()).toBeNull();
  });

  it('TC-SCRUM-185-01 neither way is shown before escala-api says if AI is on, and an error leaves the form', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/unavailability');
    fixture.detectChanges();
    http().expectOne('/api/v1/unavailabilities').flush([]);
    fixture.detectChanges();
    expect(page(fixture).querySelector('main form')).toBeNull();
    expect(page(fixture).querySelector('button.by-hand')).toBeNull();

    http().expectOne(SETTINGS).flush('fail', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(page(fixture).querySelector('textarea')).toBeNull();
    expect(page(fixture).querySelector('button.by-hand')).toBeNull();
    expect(page(fixture).querySelector('form[aria-label="Unavailability"]')).not.toBeNull();
  });

  it('TC-SCRUM-182-03 TC-SCRUM-182-33 the dates say "Loading…" until they are here, and not with the error', async () => {
    const fixture = await start();
    const dates = () => page(fixture).querySelector('.periods')?.textContent!.trim();
    expect(dates()).toBe('Loading…');

    http().expectOne('/api/v1/unavailabilities').flush('fail', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(dates(), 'TC-SCRUM-182-33 no empty box under the error').toBeUndefined();
    expect(page(fixture).querySelector('[role="alert"]')!.textContent).toBe(
      'Could not load your dates. Escala is not answering. Try again in a moment.',
    );

    page(fixture).querySelector<HTMLButtonElement>('app-load-error button')!.click();
    fixture.detectChanges();
    expect(dates()).toBe('Loading…');
    http().expectOne('/api/v1/unavailabilities').flush([]);
    fixture.detectChanges();
    expect(dates()).toBe('No dates yet.');
    expect(page(fixture).querySelector('[role="alert"]')).toBeNull();
  });

  it('a member removes a period, and the list is loaded again', async () => {
    const fixture = await start();
    http().expectOne('/api/v1/unavailabilities').flush([period]);
    fixture.detectChanges();

    const remove = page(fixture).querySelector<HTMLButtonElement>(`[data-id="${period.id}"] button.delete`)!;
    expect(remove.getAttribute('aria-label')).toMatch(/^Remove 5 – 7 December.*, All day$/);
    remove.click();
    http().expectOne({ method: 'DELETE', url: `/api/v1/unavailabilities/${period.id}` }).flush(null, { status: 204, statusText: 'No Content' });
    http().expectOne('/api/v1/unavailabilities').flush([]);
    fixture.detectChanges();

    expect(page(fixture).querySelector(`[data-id="${period.id}"]`)).toBeNull();
  });

  describe('TC-SCRUM-221-17 "Remove" pressed again before the answer, as on a slow network', () => {
    const other = { ...period, id: '00000000-0000-4000-8000-0000000000aa' };
    const removeButton = (fixture: ComponentFixture<App>, id: string) =>
      page(fixture).querySelector<HTMLButtonElement>(`[data-id="${id}"] button.delete`);
    const removed = (id: string) => http().expectOne({ method: 'DELETE', url: `/api/v1/unavailabilities/${id}` });

    async function twoPeriods() {
      const fixture = await start();
      http().expectOne('/api/v1/unavailabilities').flush([period, other]);
      fixture.detectChanges();
      removeButton(fixture, period.id)!.click();
      fixture.detectChanges();
      return fixture;
    }

    it('removes it once, and never says that it could not; the dates go as soon as the API says so', async () => {
      const fixture = await twoPeriods();
      expect(removeButton(fixture, period.id)!.getAttribute('aria-disabled')).toBe('true');
      expect(removeButton(fixture, other.id)!.hasAttribute('aria-disabled')).toBe(false);
      removeButton(fixture, period.id)!.click();
      removed(period.id).flush(null, { status: 204, statusText: 'No Content' }); // One request
      fixture.detectChanges();
      expect(removeButton(fixture, period.id)).toBeNull(); // The list is still on its way
      expect(removeButton(fixture, other.id)).not.toBeNull();
      http().expectOne('/api/v1/unavailabilities').flush([other]);
      fixture.detectChanges();
      expect(page(fixture).querySelector('[role="alert"]')).toBeNull();
    });

    it('when it could not be removed, it stays, says so, and can be pressed again', async () => {
      const fixture = await twoPeriods();
      removed(period.id).flush('fail', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();
      expect(page(fixture).querySelector('[role="alert"]')!.textContent).toBe(
        'Could not remove the dates. Escala is not answering. Try again in a moment.',
      );
      removeButton(fixture, period.id)!.click();
      removed(period.id).flush(null, { status: 204, statusText: 'No Content' });
      http().expectOne('/api/v1/unavailabilities').flush([other]);
    });
  });

  it('every role has "When I can\'t" in the menu', async () => {
    for (const role of ['MEMBER', 'SUPERVISOR', 'ADMIN']) {
      localStorage.clear();
      signInAs(role);
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({ imports: [App], providers: testProviders }).compileComponents();
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      await TestBed.inject(Router).navigateByUrl('/unavailability');
      fixture.detectChanges();
      http().expectOne('/api/v1/unavailabilities').flush([]);
      http().expectOne(SETTINGS).flush({ aiEnabled: true });
      expect(page(fixture).querySelector('nav[aria-label="Main"] a[href="/unavailability"]')).not.toBeNull();
    }
  });
});
