import { TestBed } from '@angular/core/testing';
import { Schedule, TODAY_REFRESH_MS } from './schedule';
import {
  emptyRisk,
  flushDraftRequests,
  flushRosterRisk,
  http,
  pending,
  signInAs,
  testProviders,
  todayIso,
  weekRequest,
} from '../testing/test-support';

/** Today's slots (SCRUM-78) above the week's schedule (SCRUM-65). week-schedule.spec.ts tests the week itself. */
describe('Schedule', () => {
  beforeEach(async () => {
    localStorage.clear();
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

  /** The plain roster list, not the week's `?week=` request. */
  function todayRequest() {
    return http().expectOne(
      (req) => req.method === 'GET' && req.url === '/api/v1/piquetes' && !req.params.has('week'),
    );
  }

  function render(role: string): HTMLElement {
    signInAs(role);
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    todayRequest().flush([]);
    weekRequest().flush([]);
    if (role === 'SUPERVISOR') {
      http().expectOne('/api/v1/risk/today').flush(emptyRisk);
    }
    flushDraftRequests();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the week schedule and, with no roster for today, the empty message', () => {
    const page = render('SUPERVISOR');
    expect(page.querySelector('app-week-schedule')).not.toBeNull();
    expect(page.querySelector('.week-grid')).not.toBeNull();
    expect(page.querySelector('form')).toBeNull();
    expect(page.textContent).not.toContain('Create piquete');
    expect(page.textContent).toContain('No piquete for today');
    expect(page.querySelector('[aria-label="Today\'s piquete"]')).toBeNull();
  });

  it.each(['MEMBER', 'ADMIN'])(
    'TC-SCRUM-63-01 "%s" signed in sees the week but cannot add shifts',
    (role) => {
      const page = render(role);
      expect(page.querySelectorAll('.day-column').length).toBe(7);
      expect(page.querySelectorAll('.add-slot').length).toBe(0);
      expect(page.textContent).not.toContain('Edit schedule');
      expect(page.textContent).not.toContain('Publish schedule');
      expect(page.textContent).not.toContain('Evaluation');
    },
  );

  it("TC-SCRUM-76-01 shows today's fire risk, when it was updated, and IPMA as the source", () => {
    signInAs('SUPERVISOR');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    todayRequest().flush([]);
    weekRequest().flush([]);
    flushDraftRequests();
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
    expect(fixture.nativeElement.querySelector('app-week-schedule')).not.toBeNull();
  });

  it('TC-SCRUM-76-02 shows the last value with its age and a warning that it may be out of date', () => {
    signInAs('SUPERVISOR');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    todayRequest().flush([]);
    weekRequest().flush([]);
    flushDraftRequests();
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
    signInAs('SUPERVISOR');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    todayRequest().flush([todayCrew()]);
    weekRequest().flush([]);
    flushDraftRequests();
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
    expect(fixture.nativeElement.querySelector('app-week-schedule')).not.toBeNull();
  });

  it('TC-SCRUM-78-02 shows a freed slot within a minute without reloading the page', async () => {
    vi.useFakeTimers();
    signInAs('SUPERVISOR');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    const crew = todayCrew();
    todayRequest().flush([crew]);
    weekRequest().flush([]);
    flushDraftRequests();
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
    todayRequest().flush([freed]);
    fixture.detectChanges();
    const card = page().querySelector('[aria-label="Today\'s piquete"]');
    expect(card?.textContent).not.toContain('Synthetic Driver');
    expect(card?.querySelectorAll('.open')).toHaveLength(2);
    http().expectNone('/api/v1/risk/today');
  });

  it('TC-SCRUM-78-03 shows "No piquete for today" when today has none, with no error', () => {
    signInAs('SUPERVISOR');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    todayRequest().flush([{ ...pending, dutyDate: '2020-01-15' }]);
    weekRequest().flush([]);
    flushDraftRequests();
    flushRosterRisk();
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('No piquete for today');
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('[aria-label="Today\'s piquete"]')).toBeNull();
    expect(page.querySelector('app-week-schedule')).not.toBeNull();
  });

  it('TC-SCRUM-78-04 a signed-in member sees names and functions only, never contacts or reasons', () => {
    localStorage.clear();
    signInAs('MEMBER');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    todayRequest().flush([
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
    weekRequest().flush([]);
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

  it("TC-SCRUM-68 lets the member ask to swap their own slot on today's piquete", async () => {
    signInAs('MEMBER');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    todayRequest().flush([
      {
        id: 'today',
        dutyDate: todayIso(),
        slots: [
          {
            id: 'slot-mine',
            role: 'DRIVER',
            status: 'FILLED',
            memberId: '00000000-0000-4000-8000-000000000001',
            memberName: 'Synthetic Member',
          },
        ],
      },
    ]);
    weekRequest().flush([]);
    flushDraftRequests();
    fixture.detectChanges();

    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.ask-swap');
    expect(button?.textContent).toContain('Ask to swap');
    button!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const options = http().expectOne((req) => req.method === 'GET' && req.url === '/api/v1/swaps/options');
    expect(options.request.params.get('slotId')).toBe('slot-mine');
    options.flush(
      {
        status: 409,
        error: 'Conflict',
        message: 'This shift starts in less than 2 hours. Use "I can\'t come" instead.',
        errors: [{ field: 'requesterSlotId', code: 'too_soon' }],
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.body.textContent).toContain("I can't come");
    document.querySelector<HTMLButtonElement>('mat-dialog-container button.dialog-secondary')?.click();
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
