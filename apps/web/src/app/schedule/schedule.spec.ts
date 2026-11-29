import { TestBed } from '@angular/core/testing';
import { Schedule } from './schedule';
import {
  emptyRisk,
  flushDraftRequests,
  http,
  signInAs,
  testProviders,
  weekRequest,
} from '../testing/test-support';

/** The Schedule page is the week's schedule (SCRUM-65); week-schedule.spec.ts tests the week view itself. */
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

  it("shows only the week's schedule, with no today's piquete, list or create form", () => {
    const page = render('SUPERVISOR');
    expect(page.querySelector('.week-grid')).not.toBeNull();
    expect(page.querySelector('form')).toBeNull();
    expect(page.textContent).not.toContain("Today's piquete");
    expect(page.textContent).not.toContain('All piquetes');
  });

  it.each(['MEMBER', 'ADMIN'])(
    'TC-SCRUM-63-01 "%s" signed in sees the week but cannot add shifts',
    (role) => {
      const page = render(role);
      expect(page.querySelectorAll('.day-column').length).toBe(7);
      expect(page.querySelectorAll('.add-slot').length).toBe(0);
      expect(page.textContent).not.toContain('Edit schedule');
      expect(page.textContent).not.toContain('Publish schedule');
    },
  );

  it("TC-SCRUM-76-01 shows today's fire risk, when it was updated, and IPMA as the source", () => {
    signInAs('SUPERVISOR');
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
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
});
