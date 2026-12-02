import { TestBed } from '@angular/core/testing';
import { Schedule } from './schedule';
import { emptyRisk, flushDraftRequests, http, signInAs, testProviders, weekRequest } from '../testing/test-support';

/** The week's schedule (SCRUM-65) with today's fire risk (SCRUM-76). week-schedule.spec.ts tests the week itself. */
describe('Schedule', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [Schedule],
      providers: testProviders,
    }).compileComponents();
  });

  afterEach(() => {
    http().verify();
    localStorage.clear();
  });

  function render(role: string): HTMLElement {
    signInAs(role);
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    weekRequest().flush([]);
    if (role === 'SUPERVISOR') {
      http().expectOne('/api/v1/risk/today').flush(emptyRisk);
    }
    flushDraftRequests();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  // The supervisor's page with today's fire risk answered
  function withRisk(risk: object): HTMLElement {
    signInAs('SUPERVISOR');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    weekRequest().flush([]);
    flushDraftRequests();
    http()
      .expectOne('/api/v1/risk/today')
      .flush({ ...emptyRisk, ...risk });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it("shows the week schedule only, with no list of today's piquete above it", () => {
    const page = render('SUPERVISOR');
    expect(page.querySelector('app-week-schedule')).not.toBeNull();
    expect(page.querySelector('.week-grid')).not.toBeNull();
    expect(page.querySelector('form')).toBeNull();
    expect(page.textContent).not.toContain("Today's piquete");
    expect(page.textContent).not.toContain('Filled slots');
    expect(page.textContent).not.toContain('No piquete for today');
    // Only the week is asked for, never today's roster on its own
    http().expectNone((req) => req.url === '/api/v1/piquetes' && !req.params.has('week'));
  });

  it.each(['MEMBER', 'ADMIN'])(
    'TC-SCRUM-63-01 "%s" signed in sees the week but cannot add shifts, and no fire risk',
    (role) => {
      const page = render(role);
      expect(page.querySelectorAll('.day-column').length).toBe(7);
      expect(page.querySelectorAll('.add-slot').length).toBe(0);
      expect(page.textContent).not.toContain('Edit schedule');
      expect(page.textContent).not.toContain('Publish schedule');
      expect(page.textContent).not.toContain('Fire risk:');
    },
  );

  it("TC-SCRUM-76-01 shows today's fire risk, when it was updated, and IPMA as the source, above the buttons", () => {
    const page = withRisk({ rcm: 4, fetchedAt: '2026-11-21T10:00:00Z', dataAgeHours: 0 });
    expect(page.textContent).toContain('Fire risk: 4 (very high) - updated 10:00 - Source: IPMA');
    expect(page.textContent).toContain('www.ipma.pt');
    expect(page.textContent).not.toContain('out of date');

    // In the week bar, on the right: the risk first, then the status and the buttons
    const right = page.querySelector('[week-risk]')!.parentElement!;
    expect(right.firstElementChild?.hasAttribute('week-risk')).toBe(true);
    expect(right.querySelector('output.week-status')).not.toBeNull();
    expect(right.textContent).toContain('Publish schedule');
    expect(right.parentElement!.querySelector('app-week-selector')).not.toBeNull();
  });

  it('TC-SCRUM-76-02 shows the last value with its age and a warning that it may be out of date', () => {
    const page = withRisk({ rcm: 4, fetchedAt: '2026-11-21T07:00:00Z', dataAgeHours: 3, assumedHigher: true });
    const risk = page.querySelector('[week-risk]')?.textContent ?? '';
    expect(risk).toContain('Fire risk: 4 (very high) - updated 07:00 - Source: IPMA');
    expect(risk).toContain('3 h');
    expect(risk).toContain('out of date');
    expect(risk).toContain('The schedule is unchanged.');
  });
});
