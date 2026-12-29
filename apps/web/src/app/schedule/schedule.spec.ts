import { Location } from '@angular/common';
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

  function render(role: string, week: object[] = []): HTMLElement {
    signInAs(role);
    const fixture = TestBed.createComponent(Schedule);
    fixture.detectChanges();
    weekRequest().flush(week);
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
      // A week with a shift: with none it says so, and shows no days (TC-SCRUM-221-07)
      const date = new Date().toISOString().slice(0, 10);
      const times = { startsAt: `${date}T08:00:00Z`, endsAt: `${date}T20:00:00Z` };
      const slots = [{ id: 's-1', role: 'DRIVER', status: 'OPEN', memberId: null, memberName: null }];
      const page = render(role, [{ id: 'p-1', dutyDate: date, period: 'DAY', ...times, minimumCrew: 1, slots }]);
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

  describe('the week in the address (SCRUM-221)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-24T10:00:00Z')); // 2026-W52
    });

    afterEach(() => vi.useRealTimers());

    let fixture: ComponentFixture<Schedule>;

    async function openAt(address: string, role = 'MEMBER') {
      signInAs(role);
      await go(address);
      fixture = TestBed.createComponent(Schedule);
      fixture.detectChanges();
    }

    const go = (address: string) => TestBed.inject(Router).navigateByUrl(address);

    // The week it asks the server for, and none when it asks for nothing
    function asked(): string[] {
      fixture.detectChanges();
      const requests = http().match((req) => req.url === '/api/v1/piquetes');
      requests.filter((each) => !each.cancelled).forEach((each) => each.flush([]));
      flushDraftRequests();
      http().match('/api/v1/risk/today').forEach((each) => each.flush(emptyRisk));
      fixture.detectChanges();
      return requests.map((each) => each.request.params.get('week')!);
    }

    const shown = () => (fixture.nativeElement as HTMLElement).querySelector('#week-range')!.textContent;

    function press(label: string) {
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click();
    }

    it.each(['MEMBER', 'SUPERVISOR'])('TC-SCRUM-221-01 opens on it, loaded once, for a %s', async (role) => {
      await openAt('/?week=2026-W53', role);
      expect(asked()).toEqual(['2026-W53']);
      expect(shown()).toBe('28 Dec 2026 – 3 Jan 2027');
    });

    it('TC-SCRUM-221-01 follows it while the page is open, there and back, in My Shifts', async () => {
      await openAt('/?view=week');
      expect(asked()).toEqual(['2026-W52']);

      await go('/?week=2027-W01');
      expect(asked()).toEqual(['2027-W01']);
      expect(shown()).toBe('4 – 10 January 2027');
      const mine = () => (fixture.nativeElement as HTMLElement).querySelector('.view-switch__option')!.getAttribute('aria-pressed');
      expect(mine()).toBe('true');

      await go('/?view=week');
      expect(asked()).toEqual(['2026-W52']);
      expect(mine()).toBe('false');
    });

    it('TC-SCRUM-221-02 the arrows write it, without a step for Back, and this week has none', async () => {
      await openAt('/?view=week');
      asked();
      const router = TestBed.inject(Router);
      const replaced = vi.spyOn(TestBed.inject(Location), 'replaceState');
      const added = vi.spyOn(TestBed.inject(Location), 'go');

      press('Next week');
      await fixture.whenStable();
      expect(asked()).toEqual(['2026-W53']); // Once: the address does not load it again
      expect(router.url).toBe('/?view=week&week=2026-W53');
      press('Previous week');
      await fixture.whenStable();
      expect(asked()).toEqual(['2026-W52']);
      expect(router.url).toBe('/?view=week');
      expect(replaced).toHaveBeenCalledTimes(2);
      expect(added).not.toHaveBeenCalled();
    });

    it.each(['2026-W54', '2026-W00', '9999-W53', 'next', ''])('TC-SCRUM-221-02 shows this week for "%s"', async (week) => {
      await openAt(`/?week=${week}`);
      expect(asked()).toEqual(['2026-W52']);
    });

    it('TC-SCRUM-221-01 on a page open since last week, "/" is the week of now', async () => {
      await openAt('/');
      expect(asked()).toEqual(['2026-W52']);
      vi.setSystemTime(new Date('2026-12-28T10:00:00Z'));
      await go('/');
      expect(asked()).toEqual(['2026-W53']);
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

  it.each([
    [3.2, '3 h ago'],
    [0.4, 'less than 1 h ago'], // IPMA answered something that can't be used
  ])('TC-SCRUM-221-09 says once how old the fire risk is and what that means, %s h after', (dataAgeHours, age) => {
    const page = withRisk({ rcm: 4, fetchedAt: '2026-11-21T07:00:00Z', dataAgeHours, assumedHigher: true });
    expect(page.querySelector('[week-risk] output')!.textContent!.trim()).toBe(
      `IPMA last updated this ${age}, so it may be out of date and the risk may be higher now. The schedule is unchanged.`,
    );
  });
});
