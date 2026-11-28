import { TestBed } from '@angular/core/testing';
import { Schedule, TODAY_REFRESH_MS } from './schedule';
import {
  eligible,
  emptyRisk,
  flushRosterRisk,
  http,
  pending,
  signInAs,
  testProviders,
  todayIso,
  todaysPiquete,
} from '../testing/test-support';

describe('Schedule', () => {
  beforeEach(async () => {
    localStorage.clear();
    signInAs('SUPERVISOR');
    await TestBed.configureTestingModule({
      imports: [Schedule],
      providers: testProviders,
    }).compileComponents();
  });

  afterEach(() => {
    vi.useRealTimers();
    http().verify();
    localStorage.clear();
  });

  it("should render today's piquete heading", () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([]);
    flushRosterRisk();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain("Today's piquete");
  });

  it("TC-SCRUM-46-01 lists today's date, slot and evaluation status", () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([todaysPiquete('ELIGIBLE')]);
    flushRosterRisk();
    fixture.detectChanges();
    const card = (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Today\'s piquete"]');
    expect(card?.textContent).toContain(todayIso());
    expect(card?.textContent).toContain('CREW_MEMBER');
    expect(card?.textContent).toContain('Evaluation');
    expect(card?.textContent).toContain('ELIGIBLE');
  });

  it('lists piquetes returned by the API', () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([pending]);
    flushRosterRisk();
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('2026-11-05');
    expect(text).toContain('PENDING');
  });

  it('shows an error when the list cannot be loaded', () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush('fail', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load piquetes.',
    );
  });

  it('shows the last loaded roster when the list cannot be loaded', () => {
    localStorage.setItem('escala.lastPiquetes', JSON.stringify([todaysPiquete('PENDING')]));
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush('fail', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Showing the last loaded roster');
    expect(text).toContain('PENDING');
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).toBeNull();
  });

  it('creates a piquete and polls until the slot is ELIGIBLE', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([]);
    flushRosterRisk();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('form button')?.click();
    const post = http().expectOne('/api/v1/piquetes');
    expect(post.request.method).toBe('POST');
    expect(post.request.body.dutyDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    post.flush(pending);

    http().expectOne('/api/v1/piquetes').flush([pending]);
    flushRosterRisk();
    await vi.advanceTimersByTimeAsync(1000);
    http().expectOne('/api/v1/piquetes').flush([eligible]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('ELIGIBLE');
  });

  it('shows an error when create fails, and keeps the date so it can be tried again', async () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([]);
    flushRosterRisk();

    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('form button')?.click();
    http().expectOne({ method: 'POST', url: '/api/v1/piquetes' }).flush('fail', {
      status: 500,
      statusText: 'Server Error',
    });
    fixture.detectChanges();
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Could not create the piquete.',
    );
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[name="dutyDate"]')?.value)
      .toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('TC-SCRUM-158-03 two clicks on Create piquete before the answer create one piquete; the button is disabled until the answer, then enabled again', () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([]);
    flushRosterRisk();
    fixture.detectChanges();
    const create = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('form button[type="submit"]')!;

    create.click();
    create.click();
    fixture.detectChanges();

    const post = http().expectOne({ method: 'POST', url: '/api/v1/piquetes' });
    expect(create.disabled).toBe(true);
    post.flush('fail', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(create.disabled).toBe(false);
  });

  it('TC-SCRUM-158-04 three clicks about 80 ms apart on Create piquete, with the API answering at once, create one piquete; the date is cleared and asked for again', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([]);
    flushRosterRisk();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const create = page.querySelector<HTMLButtonElement>('form button[type="submit"]')!;

    create.click();
    // a fast API: the answer and the list come back before the next click
    http().expectOne({ method: 'POST', url: '/api/v1/piquetes' }).flush(pending);
    http().expectOne({ method: 'GET', url: '/api/v1/piquetes' }).flush([pending]);
    flushRosterRisk();
    fixture.detectChanges();
    expect(create.disabled).toBe(false);

    await vi.advanceTimersByTimeAsync(80);
    create.click();
    await vi.advanceTimersByTimeAsync(80);
    create.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(http().match({ method: 'POST', url: '/api/v1/piquetes' })).toHaveLength(0);
    expect(page.querySelector<HTMLInputElement>('input[name="dutyDate"]')?.value).toBe('');
    expect(page.querySelector('[role="alert"]')?.textContent).toContain('Fill in the date.');
    expect(page.querySelectorAll('ul.list li strong')).toHaveLength(1);
  });

  it('keeps polling while the slot is still PENDING', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([]);
    flushRosterRisk();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('form button')?.click();
    http().expectOne({ method: 'POST', url: '/api/v1/piquetes' }).flush(pending);
    http().expectOne('/api/v1/piquetes').flush([pending]);
    flushRosterRisk();

    await vi.advanceTimersByTimeAsync(1000);
    http().expectOne('/api/v1/piquetes').flush([pending]);
    await vi.advanceTimersByTimeAsync(1000);
    http().expectOne('/api/v1/piquetes').flush([eligible]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('ELIGIBLE');
  });

  it('shows an error when a poll request fails', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([]);
    flushRosterRisk();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('form button')?.click();
    http().expectOne({ method: 'POST', url: '/api/v1/piquetes' }).flush(pending);
    http().expectOne('/api/v1/piquetes').flush([pending]);
    flushRosterRisk();

    await vi.advanceTimersByTimeAsync(1000);
    http().expectOne('/api/v1/piquetes').flush('fail', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load piquetes.',
    );
  });

  it('stops polling after 16 attempts', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([]);
    flushRosterRisk();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('form button')?.click();
    http().expectOne({ method: 'POST', url: '/api/v1/piquetes' }).flush(pending);
    http().expectOne('/api/v1/piquetes').flush([pending]);
    flushRosterRisk();

    for (let i = 0; i < 16; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      http().expectOne('/api/v1/piquetes').flush([pending]);
    }
    await vi.advanceTimersByTimeAsync(1000);
    http().expectNone('/api/v1/piquetes');
  });

  it.each(['MEMBER', 'ADMIN'])('TC-SCRUM-63-01 "%s" signed in sees the schedule but not the schedule editor', (role) => {
    localStorage.clear();
    signInAs(role);
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([todaysPiquete('ELIGIBLE')]);
    flushRosterRisk();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('form')).toBeNull();
    expect(page.textContent).not.toContain('Create piquete');
    const today = page.querySelector('[aria-label="Today\'s piquete"]');
    expect(today?.textContent).toContain('CREW_MEMBER');
    expect(today?.textContent).not.toContain('ELIGIBLE');
    expect(today?.textContent).not.toContain('Evaluation');
    expect(page.querySelector('ul.list')?.textContent).not.toContain('ELIGIBLE');
  });

  it('TC-SCRUM-76-01 shows today\'s fire risk, when it was updated, and IPMA as the source', () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([todaysPiquete('ELIGIBLE')]);
    http().expectOne('/api/v1/risk/today').flush({
      ...emptyRisk,
      rcm: 4,
      fetchedAt: '2026-11-21T10:00:00Z',
      dataAgeHours: 0,
    });
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Fire risk: 4 (very high) - updated 10:00 - Source: IPMA');
    expect(text).toContain('www.ipma.pt');
    expect(text).not.toContain('out of date');
  });

  it('TC-SCRUM-76-02 shows the last value with its age and a warning that it may be out of date', () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([todaysPiquete('ELIGIBLE')]);
    http().expectOne('/api/v1/risk/today').flush({
      ...emptyRisk,
      rcm: 4,
      fetchedAt: '2026-11-21T07:00:00Z',
      dataAgeHours: 3,
      assumedHigher: true,
    });
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Fire risk: 4 (very high) - updated 07:00 - Source: IPMA');
    expect(text).toContain('3 h');
    expect(text).toContain('out of date');
    expect(text).toContain('The schedule is unchanged.');
  });

  it("TC-SCRUM-78-01 lists each slot's role and member, and marks the open slot Open", () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([todayCrew()]);
    flushRosterRisk();
    fixture.detectChanges();
    const card = (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Today\'s piquete"]');
    const text = card?.textContent ?? '';
    expect(card?.querySelectorAll('mat-list-item')).toHaveLength(4);
    expect(text).toContain('CREW_CHIEF');
    expect(text).toContain('Synthetic Chief');
    expect(text).toContain('DRIVER');
    expect(text).toContain('Synthetic Driver');
    expect(text).toContain('CREW_MEMBER');
    expect(text).toContain('Synthetic Crew');
    expect(card?.querySelectorAll('.open')).toHaveLength(1);
    expect(text).toContain('Open');
    expect(text).toContain('Evaluation');
    expect(text).toContain('FILLED');
    expect(text).toContain('OPEN');
  });

  it('TC-SCRUM-78-02 shows a freed slot within a minute without reloading the page', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    const crew = todayCrew();
    http().expectOne('/api/v1/piquetes').flush([crew]);
    flushRosterRisk();
    fixture.detectChanges();
    const page = () => fixture.nativeElement as HTMLElement;
    expect(page().querySelector('[aria-label="Today\'s piquete"]')?.textContent).toContain('Synthetic Driver');

    const freed = {
      ...crew,
      slots: crew.slots.map((slot) =>
        slot.id === 'driver' ? { ...slot, status: 'OPEN', memberName: null } : slot,
      ),
    };
    await vi.advanceTimersByTimeAsync(TODAY_REFRESH_MS);
    http().expectOne({ method: 'GET', url: '/api/v1/piquetes' }).flush([freed]);
    fixture.detectChanges();
    const card = page().querySelector('[aria-label="Today\'s piquete"]');
    expect(card?.textContent).not.toContain('Synthetic Driver');
    expect(card?.querySelectorAll('.open')).toHaveLength(2);
    http().expectNone('/api/v1/risk/today');
  });

  it('TC-SCRUM-78-03 shows "No piquete for today" when today has none, with no error', () => {
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([{ ...pending, dutyDate: '2020-01-15' }]);
    flushRosterRisk();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('No piquete for today');
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('[aria-label="Today\'s piquete"]')).toBeNull();
    expect(page.textContent).toContain('2020-01-15');
  });

  it('TC-SCRUM-78-04 a signed-in member sees names and functions only, never contacts or reasons', () => {
    localStorage.clear();
    signInAs('MEMBER');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    http().expectOne('/api/v1/piquetes').flush([
      {
        id: 'today',
        dutyDate: todayIso(),
        slots: [
          {
            id: 'driver',
            role: 'DRIVER',
            status: 'FILLED',
            memberName: 'Synthetic Driver',
            contact: 'secret-contact@example.test',
            reason: 'secret-reason-marker',
          },
          { id: 'open', role: 'CREW_MEMBER', status: 'OPEN', memberName: null },
        ],
      },
    ]);
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    const card = page.querySelector('[aria-label="Today\'s piquete"]');
    expect(card?.textContent).toContain('DRIVER');
    expect(card?.textContent).toContain('Synthetic Driver');
    expect(card?.textContent).toContain('CREW_MEMBER');
    expect(card?.querySelector('.open')?.textContent).toContain('Open');
    expect(page.textContent).not.toContain('secret-contact@example.test');
    expect(page.textContent).not.toContain('secret-reason-marker');
    expect(page.textContent).not.toContain('FILLED');
    expect(page.textContent).not.toContain('Evaluation');
    expect(page.querySelector('form')).toBeNull();
    expect(page.textContent).not.toContain('Fire risk:');
  });
});

/** Four seats: three named, one open. memberName is not on the API until SCRUM-65. */
function todayCrew() {
  return {
    id: 'today',
    dutyDate: todayIso(),
    slots: [
      { id: 'chief', role: 'CREW_CHIEF', status: 'FILLED', memberName: 'Synthetic Chief' },
      { id: 'driver', role: 'DRIVER', status: 'FILLED', memberName: 'Synthetic Driver' },
      { id: 'crew', role: 'CREW_MEMBER', status: 'FILLED', memberName: 'Synthetic Crew' },
      { id: 'open', role: 'CREW_MEMBER', status: 'OPEN', memberName: null as string | null },
    ],
  };
}
