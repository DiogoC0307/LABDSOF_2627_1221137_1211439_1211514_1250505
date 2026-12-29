import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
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
      // My Shifts says that there are none (TC-SCRUM-182-39): the week is in the weekly schedule
      page.querySelector<HTMLButtonElement>('.view-switch__option[aria-pressed="false"]')!.click();
      TestBed.tick();
      expect(page.querySelectorAll('.day-column').length).toBe(7);
      expect(page.querySelectorAll('.add-slot').length).toBe(0);
      expect(page.textContent).not.toContain('Edit schedule');
      expect(page.textContent).not.toContain('Publish schedule');
      expect(page.textContent).not.toContain('Fire risk');
    },
  );

  describe('My Shifts and Weekly Schedule (SCRUM-67)', () => {
    const MEMBER_ID = '00000000-0000-4000-8000-000000000001';

    // A published shift this week, held by the member or by someone else
    function shift(id: string, memberId: string, memberName: string) {
      const date = '2026-11-26';
      return {
        id,
        dutyDate: date,
        period: 'DAY',
        startsAt: `${date}T08:00:00Z`,
        endsAt: `${date}T20:00:00Z`,
        minimumCrew: 1,
        slots: [{ id: `${id}-s`, role: 'CREW_MEMBER', status: 'FILLED', memberId, memberName }],
      };
    }
    const mine = shift('p-mine', MEMBER_ID, 'Synthetic Member');
    const theirs = shift('p-theirs', '99999999-9999-4999-8999-999999999999', 'Rita Colega');

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-25T10:00:00Z'));
    });

    afterEach(() => vi.useRealTimers());

    function open(role: string, week: object[]): ComponentFixture<Schedule> {
      signInAs(role);
      const fixture = TestBed.createComponent(Schedule);
      fixture.detectChanges();
      weekRequest().flush(week);
      if (role === 'SUPERVISOR') {
        http().expectOne('/api/v1/risk/today').flush(emptyRisk);
      }
      flushDraftRequests();
      fixture.detectChanges();
      return fixture;
    }

    function page(fixture: ComponentFixture<Schedule>): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    function option(fixture: ComponentFixture<Schedule>, label: string): HTMLButtonElement {
      return Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('.view-switch__option')).find(
        (button) => button.textContent?.trim() === label,
      )!;
    }

    function cards(fixture: ComponentFixture<Schedule>) {
      return Array.from(page(fixture).querySelectorAll('.shift-card')).map((card) =>
        card.getAttribute('data-shift-id'),
      );
    }

    it.each(['MEMBER', 'ADMIN'])('"%s" opens Schedule on My Shifts, and switches to the whole week', async (role) => {
      const fixture = open(role, [mine, theirs]);
      expect(page(fixture).querySelector('fieldset[aria-label="Schedule view"]')).not.toBeNull();
      expect(option(fixture, 'My Shifts').getAttribute('aria-pressed')).toBe('true');
      expect(option(fixture, 'Weekly Schedule').getAttribute('aria-pressed')).toBe('false');
      expect(cards(fixture)).toEqual(role === 'MEMBER' ? ['p-mine'] : []);

      option(fixture, 'Weekly Schedule').click();
      fixture.detectChanges();
      expect(option(fixture, 'Weekly Schedule').getAttribute('aria-pressed')).toBe('true');
      expect(cards(fixture)).toEqual(['p-mine', 'p-theirs']);
      // The week is not asked for again: both views show the same week
      http().expectNone((req) => req.url === '/api/v1/piquetes');

      // Kept in the address, so a reload stays on it
      await fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/?view=week');

      option(fixture, 'My Shifts').click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(cards(fixture)).toEqual(role === 'MEMBER' ? ['p-mine'] : []);
      expect(TestBed.inject(Router).url).toBe('/');
    });

    it('opens on the weekly schedule from the address', async () => {
      await TestBed.inject(Router).navigateByUrl('/?view=week');
      const fixture = open('MEMBER', [mine, theirs]);

      expect(option(fixture, 'Weekly Schedule').getAttribute('aria-pressed')).toBe('true');
      expect(cards(fixture)).toEqual(['p-mine', 'p-theirs']);
    });

    it("on a phone, goes to the weekly schedule from a week with none of the member's shifts", () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      onTestFinished(() => {
        vi.unstubAllGlobals();
      });
      const fixture = open('MEMBER', [theirs]);
      expect(page(fixture).textContent).toContain('You have no shifts this week.');

      Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent?.trim() === 'See the weekly schedule')!
        .click();
      fixture.detectChanges();
      expect(option(fixture, 'Weekly Schedule').getAttribute('aria-pressed')).toBe('true');
      expect(cards(fixture)).toEqual(['p-theirs']);
      expect(page(fixture).textContent).not.toContain('You have no shifts this week.');
    });

    it('puts the switch on the right of the week selector', () => {
      const fixture = open('MEMBER', [mine]);
      const selector = page(fixture).querySelector('app-week-selector')!;
      expect(selector.nextElementSibling?.classList).toContain('view-switch');
    });

    it('gives the supervisor the whole week, with no switch', () => {
      const fixture = open('SUPERVISOR', [mine, theirs]);
      expect(page(fixture).querySelector('.view-switch')).toBeNull();
      expect(cards(fixture)).toEqual(['p-mine', 'p-theirs']);
    });
  });

  it("TC-SCRUM-76-01 shows today's fire risk, when it was updated, and IPMA as the source, above the buttons", () => {
    const page = withRisk({ rcm: 4, fetchedAt: '2026-11-21T10:00:00Z', dataAgeHours: 0 });
    expect(page.textContent).toContain('Fire risk today: very high (4)');
    const source = page.querySelector<HTMLAnchorElement>('.risk a')!;
    expect(source.getAttribute('href')).toBe('https://www.ipma.pt/');
    expect(page.querySelector('.risk')!.textContent!.replace(/\s+/g, ' ')).toContain('IPMA (www.ipma.pt), 10:00');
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
    expect(risk).toContain('Fire risk today: very high (4)');
    expect(risk).toContain('07:00');
    expect(risk).toContain('3 h');
    expect(risk).toContain('out of date');
    expect(risk).toContain('The schedule is unchanged.');
  });
});
