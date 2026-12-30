import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { flushDraftRequests, http, signInAs, testProviders, weekRequest } from '../testing/test-support';
import { WeekSchedule } from './week-schedule';

const ME = '00000000-0000-4000-8000-000000000001';
const COLLEAGUE = '00000000-0000-4000-8000-000000000009';

/**
 * Who is on a shift of a published week, by name (SCRUM-175). Only the supervisor loads the members; a member has the
 * names that come with the week's slots.
 *
 * The clock is fixed on Wednesday 2026-11-25, in week 2026-W48 (23 to 29 November).
 */
describe('Names on a shift', () => {
  // Driver: the member signed in; crew member: a colleague; crew chief: nobody
  const published = {
    id: 'p-1',
    dutyDate: '2026-11-26',
    period: 'DAY',
    startsAt: '2026-11-26T08:00:00Z',
    endsAt: '2026-11-26T20:00:00Z',
    minimumCrew: 3,
    slots: [
      { id: 's1', role: 'CREW_CHIEF', status: 'OPEN', memberId: null, memberName: null },
      { id: 's2', role: 'DRIVER', status: 'CONFIRMED', memberId: ME, memberName: 'Synthetic Member' },
      { id: 's3', role: 'CREW_MEMBER', status: 'CONFIRMED', memberId: COLLEAGUE, memberName: 'Synthetic Colleague' },
    ],
  };

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T10:00:00Z'));
    await configure();
  });

  afterEach(() => {
    flushDraftRequests();
    http().verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  function configure() {
    return TestBed.configureTestingModule({
      imports: [WeekSchedule],
      providers: [...testProviders, { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    }).compileComponents();
  }

  // Opens the week, answered by the server or with no network, and then the shift
  function openShift(role: 'MEMBER' | 'SUPERVISOR', online = true, piquete: object = published): ComponentFixture<WeekSchedule> {
    signInAs(role);
    const fixture = TestBed.createComponent(WeekSchedule);
    fixture.detectChanges();
    if (online) {
      weekRequest().flush([piquete]);
    } else {
      weekRequest().flush(null, { status: 0, statusText: 'Unknown Error' });
    }
    flushDraftRequests();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-shift-id="p-1"]').click();
    fixture.detectChanges();
    return fixture;
  }

  function panel(fixture: ComponentFixture<WeekSchedule>): HTMLElement {
    return fixture.nativeElement.querySelector('[aria-label="Shift details"]');
  }

  function names(fixture: ComponentFixture<WeekSchedule>) {
    return Array.from(panel(fixture).querySelectorAll('.person:not(.person--open)')).map((each) =>
      Array.from(each.querySelectorAll('strong, .you-tag'), (part) => part.textContent?.trim()).join(' '),
    );
  }

  it('TC-SCRUM-175-01 shows a member their own name on their slot, offline too (RNF06)', async () => {
    expect(names(openShift('MEMBER'))).toEqual(['Synthetic Member You', 'Synthetic Colleague']);

    // The app opened again with no network: only the roster kept on the device is left
    TestBed.resetTestingModule();
    await configure();
    const offline = openShift('MEMBER', false);
    expect(offline.nativeElement.textContent).toContain('You are offline.');
    expect(names(offline)).toEqual(['Synthetic Member You', 'Synthetic Colleague']);
  });

  it('TC-SCRUM-175-02 shows the supervisor every name', () => {
    const fixture = openShift('SUPERVISOR');
    // Before the members are loaded, and after
    expect(names(fixture)).toEqual(['Synthetic Member', 'Synthetic Colleague']);
    http()
      .expectOne('/api/v1/members')
      .flush([
        { id: ME, fullName: 'Synthetic Member', functions: ['DRIVER'], active: true, rosterStatus: 'ACTIVE_ROSTER' },
        { id: COLLEAGUE, fullName: 'Synthetic Colleague', functions: ['CREW_MEMBER'], active: true, rosterStatus: 'ACTIVE_ROSTER' },
      ]);
    fixture.detectChanges();

    expect(names(fixture)).toEqual(['Synthetic Member', 'Synthetic Colleague']);
  });

  // As in a week being prepared: the draft has only who is on the shift, and the names come with the members
  describe('TC-SCRUM-221-18 a name that comes only with the members, on a slow network', () => {
    const nameless = { ...published, slots: published.slots.map((slot) => ({ ...slot, memberName: null })) };
    const letters = (fixture: ComponentFixture<WeekSchedule>) =>
      Array.from(panel(fixture).querySelectorAll('.person:not(.person--open) app-person-circle'), (each) => each.getAttribute('data-initials'));

    it('says "Loading…" until they are here, never that the member is unknown', () => {
      const fixture = openShift('SUPERVISOR', true, nameless);
      expect(names(fixture)).toEqual(['Loading…', 'Loading…']);
      expect(letters(fixture)).toEqual(['', '']); // As on the card of the shift
      http()
        .expectOne('/api/v1/members')
        .flush([{ id: ME, fullName: 'Synthetic Member', functions: ['DRIVER'], active: true, rosterStatus: 'ACTIVE_ROSTER' }]);
      fixture.detectChanges();
      expect(names(fixture)).toEqual(['Synthetic Member', 'Unknown member']); // Who is not among them is
    });

    it('does not say it for ever when they can not be loaded: the shift says so, with "Try again"', () => {
      const fixture = openShift('SUPERVISOR', true, nameless);
      http().expectOne('/api/v1/members').flush('', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();
      expect(panel(fixture).querySelector('[role="alert"]')?.textContent).toContain('Could not load the members.');
      expect(names(fixture)).toEqual(['Unknown member', 'Unknown member']);
    });
  });

  it('TC-SCRUM-175-03 shows a slot with nobody assigned as open, not as "Unknown member" (boundary)', () => {
    const text = panel(openShift('MEMBER')).textContent?.replace(/\s+/g, ' ');

    expect(text).toContain('Crew chief Nobody yet Needed');
    expect(text).not.toContain('Unknown member');
  });
});
