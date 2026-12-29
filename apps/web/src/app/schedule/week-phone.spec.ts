import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MyServiceType } from '../extra-hours/my-service-type';
import { flushDraftRequests, http, serviceType, signInAs, testProviders, weekRequest } from '../testing/test-support';
import { RosterChanges } from './roster-changes';
import { ScheduleDraftService } from './schedule-draft.service';
import { WeekSchedule } from './week-schedule';

const ME = '00000000-0000-4000-8000-000000000001';
const SUPERVISOR = '00000000-0000-4000-8000-000000000002';

const MEMBERS = [
  { id: ME, fullName: 'Synthetic Member', active: true, functions: ['CREW_MEMBER'] },
  { id: 'm-rita', fullName: 'Rita Colega', active: true, functions: ['CREW_CHIEF'] },
  { id: 'm-rui', fullName: 'Rui Almeida', active: true, functions: ['DRIVER'] },
];

type Slot = { role: string; memberId?: string; memberName?: string; presenceStatus?: string };

/** The Schedule on a phone (SCRUM-184). Wednesday 25 November 2026, 10:00, in the week of 23 to 29 November. */
describe('WeekSchedule on a phone (SCRUM-184)', () => {
  let wide: boolean;

  beforeEach(async () => {
    wide = false;
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T10:00:00Z'));
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: wide,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    await TestBed.configureTestingModule({
      imports: [WeekSchedule],
      providers: [...testProviders, { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    }).compileComponents();
  });

  afterEach(() => {
    flushDraftRequests();
    http().verify();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const me = (presenceStatus: string, role = 'CREW_MEMBER'): Slot => ({
    role,
    memberId: ME,
    memberName: 'Synthetic Member',
    presenceStatus,
  });
  const rita: Slot = { role: 'CREW_CHIEF', memberId: 'm-rita', memberName: 'Rita Colega', presenceStatus: 'COMING' };
  const nobody = (role: string): Slot => ({ role });

  function shift(id: string, date: string, slots: Slot[], from = `${date}T08:00:00Z`, to = `${date}T20:00:00Z`) {
    return {
      id,
      dutyDate: date,
      period: 'DAY',
      startsAt: from,
      endsAt: to,
      minimumCrew: slots.length,
      slots: slots.map((slot, index) => ({
        id: `${id}-${index}`,
        status: slot.memberId ? 'FILLED' : 'OPEN',
        ...slot,
      })),
    };
  }

  // The page as it is before escala-api answers
  function opening(role: string, mine = role !== 'SUPERVISOR'): ComponentFixture<WeekSchedule> {
    signInAs(role);
    const fixture = TestBed.createComponent(WeekSchedule);
    fixture.componentRef.setInput('mine', mine);
    fixture.detectChanges();
    return fixture;
  }

  function open(role: string, week: object[], mine = role !== 'SUPERVISOR'): ComponentFixture<WeekSchedule> {
    const fixture = opening(role, mine);
    weekRequest().flush(week);
    flushDraftRequests();
    fixture.detectChanges();
    return fixture;
  }

  // Opens the first shift; a supervisor's list of members is read then
  function openShift(fixture: ComponentFixture<WeekSchedule>) {
    page(fixture).querySelector<HTMLButtonElement>('.shift-card')!.click();
    fixture.detectChanges();
    http()
      .match('/api/v1/members')
      .forEach((request) => request.flush(MEMBERS));
    fixture.detectChanges();
  }

  const page = (fixture: ComponentFixture<WeekSchedule>) => fixture.nativeElement as HTMLElement;
  const words = (root: Element | null | undefined) => (root?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const ids = (root: ParentNode) =>
    Array.from(root.querySelectorAll('.shift-card')).map((card) => card.getAttribute('data-shift-id'));
  const titles = (fixture: ComponentFixture<WeekSchedule>) =>
    Array.from(page(fixture).querySelectorAll('.section-title, .day-title')).map(words);

  function press(fixture: ComponentFixture<WeekSchedule>, text: string, root: ParentNode = page(fixture)) {
    Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => words(button).startsWith(text))!
      .click();
    fixture.detectChanges();
  }

  const initials = (card: Element) =>
    Array.from(card.querySelectorAll('app-person-circle')).map((circle) => circle.getAttribute('data-initials'));

  describe("a member's shifts", () => {
    it('TC-SCRUM-184-01 the shift still to answer is first, also with a shift today, and one tap says "I\'m coming"', () => {
      const today = shift('p-wed', '2026-11-25', [rita, me('COMING')]);
      const friday = shift('p-fri', '2026-11-27', [rita, me('UNCONFIRMED')]);
      const saturday = shift('p-sat', '2026-11-28', [me('COMING')]);
      const fixture = open('MEMBER', [today, friday, saturday]);

      expect(titles(fixture)).toEqual(['Need your answer', 'Today', 'This week', 'Saturday 28 November']);
      expect(ids(page(fixture))).toEqual(['p-fri', 'p-wed', 'p-sat']);
      expect(words(page(fixture).querySelector('.need-answer .shift-card'))).toContain('Friday 27 November 08:00 – 20:00');
      expect(page(fixture).querySelectorAll('.answers').length).toBe(1);
      expect(words(page(fixture).querySelector('.today .coming'))).toBe("You said you're coming");

      press(fixture, "I'm coming");
      const sent = http().expectOne({ method: 'POST', url: '/api/v1/slots/p-fri-1/presence' });
      expect(sent.request.body).toEqual({ decision: 'COMING' });
      sent.flush({ slotId: 'p-fri-1', presenceStatus: 'COMING', slotStatus: 'FILLED', slotFreed: false });
      weekRequest().flush([today, { ...friday, slots: [friday.slots[0], { ...friday.slots[1], presenceStatus: 'COMING' }] }, saturday]);
      fixture.detectChanges();

      expect(titles(fixture)).toEqual(['Today', 'This week', 'Friday 27 November', 'Saturday 28 November']);
      expect(page(fixture).querySelector('.answers')).toBeNull();
      expect(words(page(fixture).querySelector('output.sr-only'))).toBe(
        "You said you're coming. Friday 27 November, 08:00 – 20:00.",
      );
      expect(document.activeElement?.getAttribute('data-shift-id')).toBe('p-fri');
    });

    it('asks nothing about a shift that has passed, and keeps the earlier days behind a button', () => {
      const fixture = open('MEMBER', [shift('p-mon', '2026-11-23', [me('UNCONFIRMED')])]);
      expect(ids(page(fixture))).toEqual([]);
      press(fixture, 'Show Monday 23 November');
      expect(ids(page(fixture))).toEqual(['p-mon']);
      expect(page(fixture).querySelector('.answers')).toBeNull();
    });

    it("shows last night's shift with today's until it ends", () => {
      const night = shift('p-night', '2026-11-24', [me('COMING')], '2026-11-24T20:00:00Z', '2026-11-25T08:00:00Z');
      vi.setSystemTime(new Date('2026-11-25T07:00:00Z'));
      const early = open('MEMBER', [night]);
      expect(words(early.nativeElement.querySelector('.today .shift-card'))).toContain('Tuesday 24 November 20:00 – 08:00');

      vi.setSystemTime(new Date('2026-11-25T08:00:00Z'));
      expect(ids(page(open('MEMBER', [night])))).toEqual([]);
    });
  });

  describe('a shift is answered until it ends', () => {
    const answersIn = (root: ParentNode) =>
      Array.from(root.querySelectorAll('button'))
        .flatMap((button) => words(button).match(/^(I'm coming|I can't come)/)?.[1] ?? []);
    const panel = (fixture: ComponentFixture<WeekSchedule>) => page(fixture).querySelector('app-shift-panel')!;

    beforeEach(() => vi.setSystemTime(new Date('2026-11-25T17:00:00Z')));

    it.each(['UNCONFIRMED', 'COMING'])(
      'TC-SCRUM-184-01a one of today that has ended (%s) asks nothing, on its card and in the shift',
      (presence) => {
        const night = shift('p-early', '2026-11-25', [rita, me(presence)], '2026-11-25T00:00:00Z', '2026-11-25T08:00:00Z');
        const fixture = open('MEMBER', [night]);
        expect(titles(fixture)).toEqual(['Today']);
        expect(ids(page(fixture))).toEqual(['p-early']);
        expect(answersIn(page(fixture))).toEqual([]);

        openShift(fixture);
        expect(words(panel(fixture))).toContain('00:00 – 08:00');
        expect(answersIn(panel(fixture))).toEqual([]);
      },
    );

    it('TC-SCRUM-184-01b one still on keeps its answers, on its card and in the shift', () => {
      const fixture = open('MEMBER', [shift('p-now', '2026-11-25', [rita, me('UNCONFIRMED')])]);
      expect(titles(fixture)).toEqual(['Need your answer']);
      expect(answersIn(page(fixture))).toEqual(["I'm coming", "I can't come"]);

      openShift(fixture);
      expect(answersIn(panel(fixture))).toEqual(["I'm coming", "I can't come"]);
    });

    it("TC-SCRUM-184-01c last night's keeps them until it ends this morning, and an earlier day has none", () => {
      const night = shift('p-night', '2026-11-24', [me('UNCONFIRMED')], '2026-11-24T20:00:00Z', '2026-11-25T08:00:00Z');
      vi.setSystemTime(new Date('2026-11-25T07:59:00Z'));
      const early = open('MEMBER', [night]);
      expect(titles(early)).toEqual(['Need your answer']);
      openShift(early);
      expect(answersIn(panel(early))).toEqual(["I'm coming", "I can't come"]);

      vi.setSystemTime(new Date('2026-11-25T08:00:00Z'));
      const later = open('MEMBER', [night]);
      press(later, 'Show Tuesday 24 November');
      openShift(later);
      expect(answersIn(page(later))).toEqual([]);
    });

    it('TC-SCRUM-184-01d the answers go when it ends while the page is open', () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date('2026-11-25T19:59:30Z') });
      const fixture = open('MEMBER', [shift('p-now', '2026-11-25', [rita, me('UNCONFIRMED')])]);
      openShift(fixture);
      expect(answersIn(panel(fixture)).length).toBe(2);

      vi.advanceTimersByTime(60_000);
      fixture.detectChanges();
      expect(titles(fixture)).toEqual(['Today']);
      expect(answersIn(page(fixture))).toEqual([]);
    });

    it.each([
      ['has ended', '2026-11-25T00:00:00Z', '2026-11-25T08:00:00Z', []],
      ['is still on', '2026-11-25T08:00:00Z', '2026-11-25T20:00:00Z', ['Mark as coming', "Mark as can't come"]],
    ])('TC-SCRUM-184-01e for a member on a shift that %s, the supervisor', (_, from, to, answers) => {
      const fixture = open('SUPERVISOR', [shift('p-today', '2026-11-25', [{ ...rita, presenceStatus: 'UNCONFIRMED' }], from, to)]);
      openShift(fixture);
      const row = Array.from(panel(fixture).querySelectorAll<HTMLElement>('.person .row')).find((each) => words(each).includes('Rita Colega'))!;
      row.click();
      fixture.detectChanges();
      expect(Array.from(panel(fixture).querySelectorAll('.row-actions button'), (each) => words(each).split(':')[0])).toEqual(answers);
      expect(row.tagName).toBe(answers.length > 0 ? 'BUTTON' : 'DIV');
    });

    it.each([
      ['until it starts', '2026-11-25T17:01:00Z', true],
      ['not once it has started', '2026-11-25T17:00:00Z', false],
    ])('TC-SCRUM-184-01f "Ask to swap" is offered %s', (_, from, offered) => {
      const fixture = open('MEMBER', [shift('p-swap', '2026-11-25', [rita, me('COMING')], from, '2026-11-25T23:00:00Z')]);
      openShift(fixture);
      expect(panel(fixture).querySelector('.ask-swap') !== null).toBe(offered);
      expect(answersIn(panel(fixture))).toEqual(["I can't come"]);
    });
  });

  describe('TC-SCRUM-184-10 "Register extension" is at the bottom of the shift (SCRUM-84)', () => {
    const ended = shift('p-tue', '2026-11-24', [rita, me('COMING')]);
    const bar = (fixture: ComponentFixture<WeekSchedule>) => page(fixture).querySelector('app-shift-panel footer');
    const actions = (fixture: ComponentFixture<WeekSchedule>) =>
      Array.from(bar(fixture)?.querySelectorAll('button') ?? []).map(words);

    function openEnded(fixture: ComponentFixture<WeekSchedule>, earlier = 'Show Tuesday 24 November') {
      press(fixture, earlier);
      openShift(fixture);
    }

    it('for a professional whose own shift has ended, and it opens the form for that shift', async () => {
      TestBed.overrideProvider(MyServiceType, serviceType(true));
      const fixture = open('MEMBER', [ended]);
      openEnded(fixture);
      expect(actions(fixture)).toEqual(['Register extension']);

      press(fixture, 'Register extension', bar(fixture)!);
      await fixture.whenStable();
      expect(words(document.querySelector('app-register-extra-hours-dialog'))).toContain(
        'Your shift: Tue 24 Nov, 08:00 – 20:00.',
      );
    });

    it("for a supervisor too, also while today's shift is being changed", () => {
      TestBed.overrideProvider(MyServiceType, serviceType(true));
      const mine = { ...me('COMING'), memberId: SUPERVISOR, memberName: 'Synthetic Supervisor' };
      const fixture = open('SUPERVISOR', [
        shift('p-early', '2026-11-25', [rita, mine], '2026-11-25T00:00:00Z', '2026-11-25T08:00:00Z'),
      ]);
      openShift(fixture);
      expect(actions(fixture)).toContain('Register extension');

      press(fixture, 'Edit schedule');
      expect(actions(fixture)).toEqual(['Edit times and places', 'Register extension']);
    });

    it('not for a volunteer', () => {
      const fixture = open('MEMBER', [ended]);
      openEnded(fixture);
      expect(actions(fixture)).toEqual([]);
    });

    it('not before the shift ends', () => {
      TestBed.overrideProvider(MyServiceType, serviceType(true));
      const fixture = open('MEMBER', [shift('p-now', '2026-11-25', [rita, me('COMING')])]);
      openShift(fixture);
      expect(actions(fixture)).toEqual(["I can't come"]); // It has started: no "Ask to swap" either
    });

    it("not on a colleague's shift", () => {
      TestBed.overrideProvider(MyServiceType, serviceType(true));
      const fixture = open('SUPERVISOR', [shift('p-tue', '2026-11-24', [rita])]);
      openEnded(fixture, 'Show 2 earlier days');
      expect(page(fixture).querySelector('app-shift-panel')).not.toBeNull();
      expect(actions(fixture)).toEqual([]);
    });
  });

  describe('TC-SCRUM-184-07 "I can\'t come" asks first', () => {
    const friday = shift('p-fri', '2026-11-27', [rita, me('UNCONFIRMED')]);
    const question = () => document.querySelector<HTMLElement>('mat-dialog-container');

    async function ask(fixture: ComponentFixture<WeekSchedule>) {
      press(fixture, "I can't come");
      await fixture.whenStable();
    }

    async function choose(fixture: ComponentFixture<WeekSchedule>, text: string) {
      press(fixture, text, question()!);
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('names the shift and says that the place opens now; "Keep my shift" changes nothing', async () => {
      const fixture = open('MEMBER', [friday]);
      await ask(fixture);
      expect(question()!.getAttribute('role')).toBe('alertdialog');
      expect(words(question())).toContain("Tell them you can't come?");
      expect(words(question())).toContain('Friday 27 November, 08:00 – 20:00. Your place opens now');
      http().expectNone((req) => req.method === 'POST');

      await choose(fixture, 'Keep my shift');
      expect(question()).toBeNull();
      http().expectNone((req) => req.method === 'POST');
      expect(page(fixture).querySelectorAll('.answers button').length).toBe(2);
    });

    it('TC-SCRUM-182-29 sends it once confirmed; the shift leaves My Shifts and the page says who was told', async () => {
      const fixture = open('MEMBER', [friday]);
      await ask(fixture);
      await choose(fixture, "I can't come");
      const sent = http().expectOne({ method: 'POST', url: '/api/v1/slots/p-fri-1/presence' });
      expect(sent.request.body).toEqual({ decision: 'CANNOT_COME' });
      sent.flush({ slotId: 'p-fri-1', presenceStatus: 'CANNOT_COME', slotStatus: 'OPEN', slotFreed: true });
      weekRequest().flush([shift('p-fri', '2026-11-27', [rita, nobody('CREW_MEMBER')])]);
      fixture.detectChanges();

      expect(ids(page(fixture))).toEqual([]);
      expect(words(page(fixture).querySelector('output.notice'))).toBe(
        "You said you can't come. Friday 27 November, 08:00 – 20:00. " +
          'The supervisor was told. Escala is now looking for someone to cover it.',
      );
      expect(document.activeElement).toBe(page(fixture).querySelector('.week-grid'));
    });

    it('TC-SCRUM-182-29 the supervisor who marks a colleague reads that someone is being looked for', async () => {
      const fixture = open('SUPERVISOR', [friday]);
      openShift(fixture);
      press(fixture, 'Synthetic Member');
      press(fixture, "Mark as can't come");
      await fixture.whenStable();
      await choose(fixture, "Mark as can't come");
      http()
        .expectOne({ method: 'POST', url: '/api/v1/slots/p-fri-1/presence' })
        .flush({ slotId: 'p-fri-1', presenceStatus: 'CANNOT_COME', slotStatus: 'OPEN', slotFreed: true });
      weekRequest().flush([shift('p-fri', '2026-11-27', [rita, nobody('CREW_MEMBER')])]);
      fixture.detectChanges();
      expect(words(page(fixture).querySelector('output.notice'))).toBe(
        "Synthetic Member is marked as can't come. Friday 27 November, 08:00 – 20:00. Escala is now looking for someone to cover it.",
      );
    });

    it('says when it could not be sent, and keeps the two answers', async () => {
      const fixture = open('MEMBER', [friday]);
      await ask(fixture);
      await choose(fixture, "I can't come");
      http()
        .expectOne({ method: 'POST', url: '/api/v1/slots/p-fri-1/presence' })
        .flush('', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();

      expect(words(page(fixture).querySelector('[role="alert"]'))).toBe(
        'Could not send your answer. Escala is not answering. Try again in a moment.',
      );
      const buttons = page(fixture).querySelectorAll<HTMLButtonElement>('.answers button');
      expect(Array.from(buttons).map((button) => button.disabled)).toEqual([false, false]);
    });

    it('TC-SCRUM-221-05 that there is no network goes away when it is back, and nothing is sent by itself', async () => {
      const fixture = open('MEMBER', [friday]);
      const alert = () => words(page(fixture).querySelector('[role="alert"]'));
      const fails = (status: number) => {
        press(fixture, "I'm coming on Friday 27 November", page(fixture).querySelector('.answers')!);
        const request = http().expectOne({ method: 'POST', url: '/api/v1/slots/p-fri-1/presence' });
        if (status === 0) {
          request.error(new ProgressEvent('error'));
        } else {
          request.flush('', { status, statusText: 'Service Unavailable' });
        }
        fixture.detectChanges();
      };
      const networkBack = () => {
        window.dispatchEvent(new Event('online'));
        fixture.detectChanges();
      };

      fails(0);
      expect(alert()).toBe('Could not send your answer. There is no network. Check it, then try again.');
      networkBack();
      expect(alert()).toBe('');
      expect(page(fixture).querySelectorAll('.answers button').length).toBe(2);

      // Another reason is still true
      fails(503);
      networkBack();
      expect(alert()).toBe('Could not send your answer. Escala is not answering. Try again in a moment.');

      // And it goes when the answer is sent
      press(fixture, "I'm coming on Friday 27 November", page(fixture).querySelector('.answers')!);
      expect(alert()).toBe('');
      http()
        .expectOne({ method: 'POST', url: '/api/v1/slots/p-fri-1/presence' })
        .flush({ slotId: 'p-fri-1', presenceStatus: 'COMING', slotStatus: 'FILLED', slotFreed: false });
      weekRequest().flush([friday]);
      fixture.detectChanges();
      expect(alert()).toBe('');
    });

    it('closes the shift when it was given up from there, in My Shifts', async () => {
      const fixture = open('MEMBER', [friday]);
      openShift(fixture);
      press(fixture, "I can't come", page(fixture).querySelector('app-shift-panel')!);
      await fixture.whenStable();
      await choose(fixture, "I can't come");
      http()
        .expectOne({ method: 'POST', url: '/api/v1/slots/p-fri-1/presence' })
        .flush({ slotId: 'p-fri-1', presenceStatus: 'CANNOT_COME', slotStatus: 'OPEN', slotFreed: true });
      weekRequest().flush([shift('p-fri', '2026-11-27', [rita, nobody('CREW_MEMBER')])]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(page(fixture).querySelector('app-shift-panel')).toBeNull();
      expect(document.activeElement).toBe(page(fixture).querySelector('.week-grid'));
    });

    it('for a supervisor answering for someone, it says whose place it is', async () => {
      const fixture = open('SUPERVISOR', [friday]);
      openShift(fixture);
      press(fixture, 'Rita Colega', page(fixture).querySelector('app-shift-panel')!);
      // She said she is coming: only the other answer is left
      expect(words(page(fixture).querySelector('.row-actions'))).toBe("Mark as can't come: Rita Colega");
      press(fixture, "Mark as can't come");
      await fixture.whenStable();
      expect(words(question())).toContain("Mark Rita Colega as can't come?");
      expect(words(question())).toContain('Their place opens now');
      await choose(fixture, 'Keep their shift');
      http().expectNone((req) => req.method === 'POST');
    });
  });

  describe('each place of the crew', () => {
    const friday = shift('p-fri', '2026-11-27', [
      rita,
      nobody('DRIVER'),
      { role: 'DRIVER', memberId: 'm-rui', memberName: 'Rui Almeida', presenceStatus: 'COMING' },
      me('COMING'),
      nobody('CREW_MEMBER'),
    ]);

    it('TC-SCRUM-184-02 is drawn, filled or open, and the card says in words who is needed', () => {
      const card = page(open('MEMBER', [friday])).querySelector('app-shift-card')!;
      expect(initials(card)).toEqual(['RC', 'RA', '+', 'SM', '+']);
      const circles = Array.from(card.querySelectorAll('app-person-circle'));
      expect(circles.map((circle) => circle.classList.contains('open'))).toEqual([false, false, true, false, true]);
      expect(circles.map((circle) => circle.classList.contains('you'))).toEqual([false, false, false, true, false]);
      expect(words(card)).toContain('Needs 1 driver, 1 crew member');
    });

    it('TC-SCRUM-184-07e a shift swapped away in the notifications closes, and the focus stays in the notifications', () => {
      wide = true;
      const friday = shift('p-fri', '2026-11-27', [me('COMING')]);
      const saturday = shift('p-sat', '2026-11-28', [me('COMING')]);
      const fixture = open('MEMBER', [saturday]);
      openShift(fixture);
      const notification = document.body.appendChild(document.createElement('button'));
      notification.focus();

      TestBed.inject(RosterChanges).changed.next();
      weekRequest().flush([friday]);
      fixture.detectChanges();
      TestBed.tick();

      expect(ids(page(fixture))).toEqual(['p-fri']);
      expect(page(fixture).querySelector('[aria-label="Shift details"]')).toBeNull();
      expect(document.activeElement).toBe(notification);
      notification.remove();
    });

    it.each(['MEMBER', 'SUPERVISOR'])('TC-SCRUM-184-02 is a row of the shift, for the %s', (role) => {
      const fixture = open(role, [friday]);
      openShift(fixture);
      const rows = Array.from(page(fixture).querySelectorAll('.person')).map((row) =>
        words(row).replace(' expand_more', '').replace('expand_more', '').trim(),
      );
      const mine = role === 'MEMBER' ? 'Synthetic Member You Crew member Coming' : 'Synthetic Member Crew member Coming';
      expect(rows).toEqual([
        'Rita Colega Crew chief Coming',
        'Rui Almeida Driver Coming',
        'Driver Nobody yet Needed',
        mine,
        'Crew member Nobody yet Needed',
      ]);
      expect(page(fixture).querySelectorAll('.person--open app-person-circle.open').length).toBe(2);
    });

    it('TC-SCRUM-184-06 the list and the hour grid show the same shifts, crew and labels', () => {
      const night = shift('p-night', '2026-11-28', [rita], '2026-11-28T20:00:00Z', '2026-11-29T08:00:00Z');
      const shown = (fixture: ComponentFixture<WeekSchedule>) =>
        new Map(
          Array.from(page(fixture).querySelectorAll('app-shift-card')).map((card) => [
            card.querySelector('.shift-card')!.getAttribute('data-shift-id'),
            [words(card.querySelector('.shift-card')), initials(card)],
          ]),
        );
      const list = shown(open('SUPERVISOR', [friday, night]));
      wide = true;
      const grid = shown(open('SUPERVISOR', [friday, night]));
      expect(list.size).toBe(2);
      expect(grid).toEqual(list);
    });
  });

  describe('the supervisor', () => {
    const full = shift('p-mon', '2026-11-23', [rita]);
    const short = shift('p-fri', '2026-11-27', [rita, nobody('DRIVER')]);

    const days = (fixture: ComponentFixture<WeekSchedule>) =>
      Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('.strip-day'));

    it('TC-SCRUM-184-03 the seven days say if they are full, need people or have no shifts, and go to their shifts', async () => {
      const fixture = open('SUPERVISOR', [full, short]);
      expect(days(fixture).map(words)).toEqual([
        'Mon 23 November, full',
        'Tue 24 November, no shifts',
        'Wed 25 November, no shifts',
        'Thu 26 November, no shifts',
        'Fri 27 November, needs people',
        'Sat 28 November, no shifts',
        'Sun 29 November, no shifts',
      ]);
      expect(days(fixture)[2].getAttribute('aria-current')).toBe('date');

      days(fixture)[4].click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement?.getAttribute('data-day')).toBe('2026-11-27');

      // A day behind "Show 2 earlier days" is shown first
      expect(ids(page(fixture))).toEqual(['p-fri']);
      days(fixture)[0].click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement?.getAttribute('data-day')).toBe('2026-11-23');
      expect(ids(page(fixture))).toEqual(['p-fri', 'p-mon']);
    });

    it('TC-SCRUM-184-03 the bar at the bottom has the status and only what can be done', () => {
      const fixture = open('SUPERVISOR', [short]);
      const bar = () => page(fixture).querySelector('.publish-bar')!;
      expect(words(bar())).toBe('Published Edit schedule');
      expect(page(fixture).querySelectorAll('output.week-status').length).toBe(1);

      press(fixture, 'Edit schedule');
      expect(words(bar())).toBe('Editing · no changes yet Stop editing');
      openShift(fixture);
      press(fixture, 'Edit times and places');
      press(fixture, 'Crew member', page(fixture).querySelector('app-shift-panel')!);
      expect(words(bar())).toBe('1 change not published Discard Publish');
      http()
        .match('/api/v1/candidate-checks')
        .forEach((check) => check.flush({ id: 'check', status: 'DONE', candidates: [] }));

      press(fixture, 'Discard');
      expect(words(bar())).toBe('Published Edit schedule');
    });

    it('a member has no bar and no days under the week', () => {
      const fixture = open('MEMBER', [short]);
      expect(page(fixture).querySelector('.publish-bar')).toBeNull();
      expect(days(fixture)).toEqual([]);
      expect(page(fixture).querySelectorAll('output.week-status').length).toBe(1);
    });
  });

  describe('TC-SCRUM-182-03 until the week is here, nobody is told that it has no shifts', () => {
    const status = (fixture: ComponentFixture<WeekSchedule>) => words(page(fixture).querySelector('output.week-status'));

    for (const [role, mine] of [
      ['SUPERVISOR', false],
      ['MEMBER', false],
      ['MEMBER', true],
    ] as const) {
      it(`${role}, ${mine ? 'My Shifts' : 'the whole week'}: "Loading…", then the week`, () => {
        const fixture = opening(role, mine);
        expect(status(fixture)).toBe('Loading…');
        expect(words(page(fixture))).not.toMatch(/no shifts/i);

        weekRequest().flush([shift('p-fri', '2026-11-27', [rita])]);
        flushDraftRequests();
        fixture.detectChanges();
        expect(status(fixture)).toBe('Published');
      });
    }

    for (const role of ['SUPERVISOR', 'MEMBER']) {
      it(`${role}: a week that has passed keeps its status, and its days say "No shifts yet." once it is here`, () => {
        const fixture = open(role, [], false);
        page(fixture).querySelector<HTMLButtonElement>('button[aria-label="Previous week"]')!.click();
        fixture.detectChanges();
        expect(status(fixture)).toBe("Past week · can't be changed");
        expect(words(page(fixture))).not.toMatch(/no shifts/i);

        weekRequest().flush([shift('p-old', '2026-11-18', [rita])]);
        flushDraftRequests();
        fixture.detectChanges();
        expect(status(fixture)).toBe("Past week · can't be changed");
        expect(page(fixture).querySelectorAll('.day-list-item').length).toBe(7);
        expect(words(page(fixture)).match(/No shifts yet\./g)?.length).toBe(6);
        if (role === 'SUPERVISOR') {
          const strip = Array.from(page(fixture).querySelectorAll('.strip-day'));
          expect(strip.slice(1, 3).map(words)).toEqual(['Tue 17 November, no shifts', 'Wed 18 November, full']);
        }
      });
    }

    it('and when it cannot be loaded, "Not loaded"', () => {
      const fixture = opening('SUPERVISOR');
      weekRequest().flush('fail', { status: 503, statusText: 'Service Unavailable' });
      flushDraftRequests();
      fixture.detectChanges();
      expect(status(fixture)).toBe('Not loaded');
      expect(words(page(fixture))).not.toMatch(/no shifts/i);
    });
  });

  describe('a week that does not load', () => {
    const fail = (status: number) => {
      const body = status === 0 ? new ProgressEvent('error') : null;
      weekRequest().flush(body, { status, statusText: 'Failed' });
      flushDraftRequests();
    };
    const alert = (fixture: ComponentFixture<WeekSchedule>) => words(page(fixture).querySelector('[role="alert"]'));
    const note = (fixture: ComponentFixture<WeekSchedule>) => words(page(fixture).querySelector('p.notice'));

    // 504 with no body is the service worker's answer when there is no network
    for (const [what, status, why] of [
      ['no network', 0, 'There is no network. Check it, then try again.'],
      ['no network, in the installed app', 504, 'There is no network. Check it, then try again.'],
      ['the server failed', 503, 'Escala is not answering. Try again in a moment.'],
    ] as const) {
      it(`TC-SCRUM-182-11 ${what}: says which, and "Try again" loads the week`, () => {
        const fixture = opening('MEMBER');
        fail(status);
        fixture.detectChanges();
        expect(alert(fixture)).toBe(`Could not load the week's schedule. ${why}`);

        press(fixture, 'Try again');
        expect(alert(fixture)).toBe('');
        expect(words(page(fixture).querySelector('output.week-status'))).toBe('Loading…');
        weekRequest().flush([shift('p-fri', '2026-11-27', [me('COMING')])]);
        fixture.detectChanges();
        expect(ids(page(fixture))).toEqual(['p-fri']);
        expect(alert(fixture)).toBe('');
      });
    }

    for (const [what, status, start] of [
      ['no network', 0, 'You are offline.'],
      ['no network, in the installed app', 504, 'You are offline.'],
      ['the server failed', 503, 'Escala is not answering.'],
    ] as const) {
      it(`TC-SCRUM-182-11 ${what}, with the week kept on the device: "${start}" over it, and "Try again"`, () => {
        const friday = shift('p-fri', '2026-11-27', [me('COMING')]);
        open('MEMBER', [friday]).destroy();
        const fixture = opening('MEMBER');
        // The page kept it in memory too: only the note says that it is not from now
        fail(status);
        fixture.detectChanges();
        expect(note(fixture)).toBe(`${start} Showing the last loaded roster, last updated at 10:00.`);
        expect(words(page(fixture).querySelector('p.notice > output'))).toBe(note(fixture)); // An output is a status
        expect(ids(page(fixture))).toEqual(['p-fri']);

        press(fixture, 'Try again');
        expect(words(page(fixture).querySelector('output.notice'))).toBe('Loading…');
        fail(status);
        fixture.detectChanges();
        expect(note(fixture)).toContain(start);
        press(fixture, 'Try again');
        weekRequest().flush([friday]);
        fixture.detectChanges();
        expect(page(fixture).querySelector('.notice')).toBeNull();
      });
    }

    describe('the draft that a supervisor left on the server, with the week kept on the device', () => {
      const DRAFT = '/api/v1/schedule-drafts/2026-W48';
      const friday = shift('p-fri', '2026-11-27', [rita]);
      const crew = [{ role: 'CREW_CHIEF', count: 1 }];
      const added = {
        key: 'new-1',
        id: null,
        dutyDate: '2026-11-28',
        period: 'DAY',
        startsAt: '2026-11-28T08:00:00Z',
        endsAt: '2026-11-28T20:00:00Z',
        crew,
        assigned: [],
      };
      const kept = {
        ...added,
        key: 'p-fri',
        id: 'p-fri',
        dutyDate: '2026-11-27',
        startsAt: '2026-11-27T08:00:00Z',
        endsAt: '2026-11-27T20:00:00Z',
        assigned: [{ role: 'CREW_CHIEF', memberId: 'm-rita' }],
      };
      const draftRequest = () => http().expectOne({ method: 'GET', url: DRAFT });
      const status = (fixture: ComponentFixture<WeekSchedule>) => words(page(fixture).querySelector('output.week-status'));
      const failed = () => {
        const fixture = opening('SUPERVISOR');
        fail(0);
        fixture.detectChanges();
        expect(note(fixture)).toContain('You are offline.');
        expect(status(fixture)).toBe('Published · draft not checked');
        return fixture;
      };
      // The server answers with the published week, and with a draft that has one more shift
      const answerWithDraft = (fixture: ComponentFixture<WeekSchedule>) => {
        weekRequest().flush([friday]);
        draftRequest().flush({ week: '2026-W48', updatedAt: '2026-11-25T09:00:00Z', shifts: [kept, added] });
        fixture.detectChanges();
      };
      const changeOnDevice = (fixture: ComponentFixture<WeekSchedule>) => {
        TestBed.inject(ScheduleDraftService).remove('2026-11-23', 'p-fri');
        fixture.detectChanges();
        expect(status(fixture)).toBe('1 change · draft not checked');
        expect(ids(page(fixture))).toEqual([]);
      };
      beforeEach(() =>
        localStorage.setItem(
          'escala.lastPiquetes',
          JSON.stringify({ week: '2026-W48', piquetes: [friday], savedAt: '2026-11-25T09:30:00Z' }),
        ),
      );

      it('TC-SCRUM-182-11 comes with "Try again" when they changed nothing on the device', () => {
        const fixture = failed();
        press(fixture, 'Try again');
        answerWithDraft(fixture);
        expect(page(fixture).querySelector('p.notice')).toBeNull();
        expect(status(fixture)).toBe('1 change not published');
        expect(ids(page(fixture))).toHaveLength(2);
      });

      it('TC-SCRUM-182-11 is known not to be there after "Try again", and then the week is "Published"', () => {
        const fixture = failed();
        press(fixture, 'Try again');
        weekRequest().flush([friday]);
        draftRequest().flush(null, { status: 404, statusText: 'Not Found' });
        fixture.detectChanges();
        expect(status(fixture)).toBe('Published');
        fixture.destroy();
        opening('SUPERVISOR');
        weekRequest().flush([friday]);
        http().expectNone({ method: 'GET', url: DRAFT }); // Known now, so it is not asked for again
      });

      it('TC-SCRUM-182-11 does not take the place of what they changed on the device, and is said not to be checked', () => {
        const fixture = failed();
        changeOnDevice(fixture);
        press(fixture, 'Try again');
        weekRequest().flush([friday]);
        http().expectNone(() => true); // Not asked for, not saved over and not deleted
        fixture.detectChanges();
        expect(page(fixture).querySelector('p.notice')).toBeNull();
        expect(status(fixture)).toBe('1 change · draft not checked');
        expect(ids(page(fixture))).toEqual([]);
      });

      it('TC-SCRUM-182-11 does not take the place of a change made while it was coming', () => {
        const fixture = failed();
        press(fixture, 'Try again');
        changeOnDevice(fixture);
        answerWithDraft(fixture);
        http().expectNone(() => true);
        expect(status(fixture)).toBe('1 change · draft not checked');
        expect(ids(page(fixture))).toEqual([]);
      });

      it('TC-SCRUM-182-11 is still said not to be checked when the server gives the week and not the draft', () => {
        const fixture = failed();
        press(fixture, 'Try again');
        weekRequest().flush([friday]);
        draftRequest().flush(null, { status: 503, statusText: 'Service Unavailable' });
        fixture.detectChanges();
        expect(note(fixture)).toContain('Escala is not answering.');
        expect(status(fixture)).toBe('Published · draft not checked');
      });

      it('TC-SCRUM-182-11 comes also when they went to another page and back', () => {
        failed().destroy();
        const again = opening('SUPERVISOR');
        answerWithDraft(again);
        expect(status(again)).toBe('1 change not published');
      });

      it('TC-SCRUM-182-11 comes also when they went to another week and back', () => {
        const fixture = failed();
        const go = (label: string) => {
          page(fixture).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
          fixture.detectChanges();
        };
        go('Next week');
        weekRequest().flush([]);
        flushDraftRequests();
        fixture.detectChanges();
        expect(status(fixture)).toBe('No shifts yet');
        go('Previous week');
        answerWithDraft(fixture);
        expect(status(fixture)).toBe('1 change not published');
      });

      it('TC-SCRUM-182-11 comes also with "Discard", when what they changed was in its place', () => {
        const fixture = failed();
        changeOnDevice(fixture);
        press(fixture, 'Try again');
        weekRequest().flush([friday]);
        fixture.detectChanges();
        press(fixture, 'Discard');
        answerWithDraft(fixture);
        expect(status(fixture)).toBe('1 change not published');
        expect(ids(page(fixture))).toHaveLength(2);
      });
    });

    it('TC-SCRUM-182-11 the error of one week is not said of the next', () => {
      const fixture = opening('MEMBER');
      fail(503);
      fixture.detectChanges();
      page(fixture).querySelector<HTMLButtonElement>('button[aria-label="Next week"]')!.click();
      fixture.detectChanges();
      expect(alert(fixture)).toBe('');
      expect(words(page(fixture).querySelector('output.week-status'))).toBe('Loading…');
      weekRequest().flush([]);
    });

    for (const phone of [true, false]) {
      it(`TC-SCRUM-182-12 ${phone ? 'on a phone' : 'on a computer'} the supervisor sees no empty days and nothing to edit`, () => {
        wide = !phone;
        const fixture = opening('SUPERVISOR');
        expect(page(fixture).querySelectorAll('.day-title, .day-column').length).toBeGreaterThan(0);
        fail(503);
        fixture.detectChanges();
        expect(page(fixture).querySelectorAll('.day-title, .day-column, .strip-day, .earlier')).toHaveLength(0);
        expect(words(page(fixture))).not.toContain('Edit schedule');
        press(fixture, 'Try again');
        weekRequest().flush([shift('p-fri', '2026-11-27', [rita])]);
        flushDraftRequests();
        fixture.detectChanges();
        expect(ids(page(fixture))).toEqual(['p-fri']);
      });
    }
  });

  describe('the people for an open place', () => {
    const open1 = shift('p-fri', '2026-11-27', [rita, nobody('DRIVER')]);
    const check = () => http().expectOne('/api/v1/candidate-checks');
    const refused = (...rules: string[]) => ({
      id: 'check',
      status: 'DONE',
      candidates: [{ memberId: 'm-rui', result: 'INELIGIBLE', rules }],
    });

    // The supervisor adds a driver: the members and the check are not answered yet
    function adding() {
      wide = true;
      const fixture = open('SUPERVISOR', [open1]);
      press(fixture, 'Edit schedule');
      page(fixture).querySelector<HTMLButtonElement>('.shift-card')!.click();
      fixture.detectChanges();
      return fixture;
    }
    const panelOf = (fixture: ComponentFixture<WeekSchedule>) => page(fixture).querySelector('app-shift-panel')!;

    it.each([
      ['RN03', 'No valid driving licence of the class this vehicle needs on the day of this shift.'],
      ['RN06', "Said they can't come during this shift."],
      ['RN07', 'Not enough rest between this shift and another one.'],
      ['RN08', 'Past the active-roster age limit.'],
      ['RN12', 'Over the weekly hours limit with this shift.'],
      ['RN13', 'On a night shift the night before or after.'],
      ['RN14', 'Shift too long for a volunteer.'],
      ['RN99', "Can't be assigned (RN99)."],
    ])('TC-SCRUM-182-15 says why someone is not offered: %s', (rule, sentence) => {
      const fixture = adding();
      http().expectOne('/api/v1/members').flush(MEMBERS);
      check().flush(refused(rule));
      fixture.detectChanges();
      expect(words(panelOf(fixture).querySelector('.cant-come li'))).toBe(`Rui Almeida ${sentence}`);
    });

    it('TC-SCRUM-182-15 gives every reason, also one that alone does not list them', () => {
      const fixture = adding();
      http().expectOne('/api/v1/members').flush(MEMBERS);
      check().flush(refused('RN02', 'RN05', 'RN06'));
      fixture.detectChanges();
      expect(words(panelOf(fixture).querySelector('.cant-come li'))).toBe(
        "Rui Almeida No valid TAS on the day of this shift. Already on another shift then. Said they can't come during this shift.",
      );
    });

    it('TC-SCRUM-182-16 until the members are here nobody is told that nobody is free, and "Try again" loads them', () => {
      const fixture = adding();
      check().flush({ id: 'check', status: 'DONE', candidates: [{ memberId: 'm-rui', result: 'ELIGIBLE', rules: [] }] });
      fixture.detectChanges();
      expect(words(panelOf(fixture))).toContain('Checking who can come…');
      expect(words(panelOf(fixture))).not.toMatch(/nobody else|0 can come/i);

      http().expectOne('/api/v1/members').flush('fail', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();
      expect(words(panelOf(fixture).querySelector('[role="alert"]'))).toBe(
        'Could not load the members. Escala is not answering. Try again in a moment.',
      );
      expect(words(panelOf(fixture))).not.toMatch(/nobody else|can come|Checking/i);

      press(fixture, 'Try again', panelOf(fixture));
      http().expectOne('/api/v1/members').flush(MEMBERS);
      fixture.detectChanges();
      expect(words(panelOf(fixture).querySelector('.offer'))).toContain('1 can come');
      expect(words(panelOf(fixture).querySelector('.candidate'))).toContain('Rui Almeida');
    });

    it('TC-SCRUM-182-16 says who the worker could not check, and not that nobody is free', () => {
      const fixture = adding();
      http().expectOne('/api/v1/members').flush(MEMBERS);
      check().flush({ id: 'check', status: 'DONE', candidates: [{ memberId: 'm-rui', result: 'NOT_CHECKED', rules: [] }] });
      fixture.detectChanges();
      expect(words(panelOf(fixture).querySelector('.not-checked'))).toBe("Couldn't check Rui Almeida. Check again");
      expect(words(panelOf(fixture))).not.toMatch(/nobody else/i);

      press(fixture, 'Check again', panelOf(fixture));
      check().flush({ id: 'check', status: 'DONE', candidates: [{ memberId: 'm-rui', result: 'ELIGIBLE', rules: [] }] });
      fixture.detectChanges();
      expect(words(panelOf(fixture).querySelector('.offer'))).toContain('1 can come');
    });
  });

  describe('TC-SCRUM-184-05 a week with no shifts says what to do next', () => {
    it('to a member in My Shifts, and where the other weeks are (TC-SCRUM-182-36)', () => {
      const fixture = open('MEMBER', [shift('p-fri', '2026-11-27', [rita])]);
      const said = [...page(fixture).querySelectorAll('.none-mine :is(p, button)')].map(words);
      expect(said).toEqual(['You have no shifts this week.', 'The arrows above show other weeks.', 'See the weekly schedule']);
    });

    it('to a member in the weekly schedule, without seven empty days', () => {
      const fixture = open('MEMBER', [], false);
      expect(words(page(fixture).querySelector('.empty-week'))).toBe('No shifts are published for this week yet.');
      expect(page(fixture).querySelector('.day-list-item')).toBeNull();
    });

    it('to the supervisor, whose "Add shift" starts editing and asks for the shift of today', async () => {
      const fixture = open('SUPERVISOR', []);
      expect(words(page(fixture).querySelector('.empty-week p'))).toBe('No shifts yet. Add the first one.');
      press(fixture, 'Add shift');
      await fixture.whenStable();
      const dialog = document.querySelector<HTMLElement>('mat-dialog-container')!;
      expect(words(dialog)).toContain('Wednesday 25 November');
      press(fixture, 'Cancel', dialog);
      await fixture.whenStable();
      expect(words(page(fixture).querySelector('.publish-bar'))).toContain('Editing · no changes yet');
    });
  });
});
