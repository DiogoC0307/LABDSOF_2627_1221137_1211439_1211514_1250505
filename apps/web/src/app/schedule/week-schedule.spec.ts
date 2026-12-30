import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { AuthService, LAST_PIQUETES_KEY } from '../auth/auth.service';
import { RosterChanges } from './roster-changes';
import { ScheduleDraftService } from './schedule-draft.service';
import { WeekSchedule } from './week-schedule';
import {
  SESSION_KEY,
  flushDraftRequests,
  http,
  isDraftRequest,
  isWeekRequest,
  setValue,
  signInAs,
  testProviders,
  weekRequest,
} from '../testing/test-support';

/**
 * Schedule page
 *
 * The clock is fixed on Wednesday 2026-11-25, in week 2026-W48 (23 to 29 November): Monday and Tuesday have passed.
 */
describe('WeekSchedule', () => {
  function render(role: string) {
    signInAs(role);
    const fixture = TestBed.createComponent(WeekSchedule);
    fixture.detectChanges();
    return fixture;
  }

  // Answers the week's piquetes and, for a supervisor, their draft of it saved on the server (none by default)
  function flushWeek(
    fixture: ComponentFixture<WeekSchedule>,
    week: string,
    body: object | string = [],
    options?: { status: number; statusText: string },
    draft: object | null = null,
  ) {
    const request = weekRequest();
    expect(request.request.params.get('week')).toBe(week);
    request.flush(body, options);
    http()
      .match((req) => req.method === 'GET' && isDraftRequest(req))
      .filter((each) => !each.cancelled)
      .forEach((each) => {
        expect(each.request.url).toBe(`/api/v1/schedule-drafts/${week}`);
        if (draft) {
          each.flush(draft);
        } else {
          each.flush(null, { status: 404, statusText: 'Not Found' });
        }
      });
    fixture.detectChanges();
  }

  function element(fixture: ComponentFixture<WeekSchedule>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function click(fixture: ComponentFixture<WeekSchedule>, selector: string) {
    element(fixture).querySelector<HTMLElement>(selector)!.click();
    fixture.detectChanges();
  }

  function buttonByText(root: ParentNode, text: string): HTMLButtonElement | undefined {
    return Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.replace(/\s+/g, ' ').trim() === text,
    );
  }

  function press(fixture: ComponentFixture<WeekSchedule>, text: string) {
    buttonByText(document, text)!.click();
    fixture.detectChanges();
  }

  // The two lines of the week bar: "This week" over "23 – 29 November 2026"
  function title(fixture: ComponentFixture<WeekSchedule>) {
    const relative = element(fixture).querySelector('#week-relative')?.textContent?.trim();
    const range = element(fixture).querySelector('#week-range')?.textContent?.trim();
    return `${relative} / ${range}`;
  }

  function status(fixture: ComponentFixture<WeekSchedule>) {
    return element(fixture).querySelector('output.week-status')?.textContent?.trim();
  }

  function toggle(fixture: ComponentFixture<WeekSchedule>): HTMLButtonElement {
    return element(fixture).querySelector<HTMLButtonElement>('.week-toggle')!;
  }

  // The calendar opens in the CDK overlay container, at the end of the page, not inside the component
  function calendar(): HTMLElement | null {
    return document.querySelector<HTMLElement>('.calendar');
  }

  function clickInCalendar(fixture: ComponentFixture<WeekSchedule>, selector: string) {
    calendar()!.querySelector<HTMLElement>(selector)!.click();
    fixture.detectChanges();
  }

  function calendarRows() {
    return Array.from(calendar()?.querySelectorAll<HTMLButtonElement>('.calendar-week') ?? []);
  }

  function columns(fixture: ComponentFixture<WeekSchedule>) {
    return Array.from(element(fixture).querySelectorAll<HTMLElement>('.day-column'));
  }

  function slotsPerDay(fixture: ComponentFixture<WeekSchedule>) {
    return columns(fixture).map((column) => column.querySelectorAll('.add-slot').length);
  }

  function panel(fixture: ComponentFixture<WeekSchedule>) {
    return element(fixture).querySelector<HTMLElement>('[aria-label="Shift details"]');
  }

  // Shift side panel's role buttons
  function chooseRoles(fixture: ComponentFixture<WeekSchedule>, ...names: string[]) {
    for (const name of names) {
      const choice = Array.from(
        panel(fixture)!.querySelectorAll<HTMLButtonElement>('.role-choice'),
      ).find((button) => button.textContent?.trim() === name)!;
      choice.click();
      fixture.detectChanges();
    }
  }

  // The text as it is read, with single spaces
  function words(root: Element | null | undefined) {
    return (root?.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  // The times, roles and numbers of the shift shown, behind "Edit times and places"
  function openEditor(fixture: ComponentFixture<WeekSchedule>) {
    press(fixture, 'Edit times and places');
  }

  // Opens the row of someone on the shift shown, for what can be done for them
  function openRow(fixture: ComponentFixture<WeekSchedule>, name: string) {
    Array.from(panel(fixture)!.querySelectorAll<HTMLButtonElement>('button.row'))
      .find((row) => words(row).includes(name))!
      .click();
    fixture.detectChanges();
  }

  function dialog() {
    return document.querySelector<HTMLElement>('mat-dialog-container');
  }

  // Presses a role's button in the Add shift dialog
  function chooseInDialog(fixture: ComponentFixture<WeekSchedule>, name: string) {
    Array.from(dialog()!.querySelectorAll<HTMLButtonElement>('.role-choice'))
      .find((button) => button.textContent?.trim() === name)!
      .click();
    fixture.detectChanges();
  }

  // "+ Add shift" on a day of the week (0 is Monday), then the roles in the dialog, then "Create shift"
  async function addShift(
    fixture: ComponentFixture<WeekSchedule>,
    day: number,
    roles = ['Crew chief'],
  ) {
    columns(fixture)[day].querySelector<HTMLButtonElement>('.add-slot')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    for (const role of roles) {
      chooseInDialog(fixture, role);
    }
    press(fixture, 'Create shift');
    await fixture.whenStable();
    fixture.detectChanges();
    flushDirectory(fixture);
  }

  // Members as GET /api/v1/members answers: an inactive one and one off the active roster are never candidates
  const apiMembers = [
    { id: 'm-ana', fullName: 'Ana Costa', functions: ['CREW_CHIEF', 'CREW_MEMBER'] },
    { id: 'm-rui', fullName: 'Rui Almeida', functions: ['CREW_CHIEF', 'DRIVER', 'CREW_MEMBER'] },
    { id: 'm-joao', fullName: 'João Pereira', functions: ['DRIVER', 'CREW_MEMBER'] },
    { id: 'm-marta', fullName: 'Marta Silva', functions: ['DRIVER', 'CREW_MEMBER'] },
    { id: 'm-pedro', fullName: 'Pedro Santos', functions: ['CREW_MEMBER'] },
    { id: 'm-ines', fullName: 'Inês Rodrigues', functions: ['CREW_MEMBER'] },
    { id: 'm-sofia', fullName: 'Sofia Martins', functions: ['CREW_MEMBER'] },
    { id: 'm-carlos', fullName: 'Carlos Gomes', functions: ['CREW_CHIEF'] },
    { id: 'm-beatriz', fullName: 'Beatriz Lopes', functions: ['CREW_MEMBER'] },
    { id: 'm-old', fullName: 'Zé Inativo', active: false, functions: ['CREW_CHIEF'] },
    {
      id: 'm-admin',
      fullName: 'Synthetic Admin',
      rosterStatus: 'COMMAND_ROSTER',
      functions: ['CREW_CHIEF'],
    },
  ].map((member) => ({ active: true, rosterStatus: 'ACTIVE_ROSTER', ...member }));

  // Who said they can't come, as the worker gets it in each check: Ana all of Tuesday 1 December, Sofia only until 06:00
  const teamUnavailability = [
    { memberId: 'm-ana', startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-02T00:00:00Z' },
    { memberId: 'm-sofia', startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-01T06:00:00Z' },
  ];

  function isDirectoryRequest(req: { url: string }): boolean {
    return req.url === '/api/v1/members' || req.url === '/api/v1/candidate-checks';
  }

  function isCandidateCheck(req: { method: string; url: string }): boolean {
    return req.method === 'POST' && req.url === '/api/v1/candidate-checks';
  }

  interface CheckBody {
    startsAt: string;
    endsAt: string;
    role: string;
    requiresTas?: boolean;
    licenceClass?: string;
    otherShifts: { memberId: string; startsAt: string; endsAt: string }[];
  }

  // Whose TAS has expired, for a slot that requires one
  const withoutValidTas = new Set(['m-joao']);

  // Who holds only class B, for a Driver role that needs another class
  const onlyClassB = new Set(['m-marta']);

  /**
   * The eligibility worker's answer, as escala-api gives it (SCRUM-171), for every member with the role: RN01 off the
   * active roster, RN02 no valid TAS on a slot that requires one, RN03 no licence of the class asked for, RN05 on another shift of the week at the same time,
   * RN06 said they can't come.
   */
  function workerAnswer(body: CheckBody) {
    const start = Date.parse(body.startsAt);
    const end = Date.parse(body.endsAt);
    const during = (from: string, to: string) => Date.parse(from) < end && start < Date.parse(to);
    return {
      id: 'check-' + body.role,
      status: 'DONE',
      candidates: apiMembers
        .filter((member) => member.functions.includes(body.role))
        .map((member) => {
          const rules: string[] = [];
          if (!member.active || member.rosterStatus !== 'ACTIVE_ROSTER') {
            rules.push('RN01');
          }
          if (body.requiresTas && withoutValidTas.has(member.id)) {
            rules.push('RN02');
          }
          if (body.licenceClass && body.licenceClass !== 'B' && onlyClassB.has(member.id)) {
            rules.push('RN03');
          }
          if (
            body.otherShifts.some(
              (other) => other.memberId === member.id && during(other.startsAt, other.endsAt),
            )
          ) {
            rules.push('RN05');
          }
          if (
            teamUnavailability.some(
              (period) => period.memberId === member.id && during(period.startsAt, period.endsAt),
            )
          ) {
            rules.push('RN06');
          }
          return {
            memberId: member.id,
            result: rules.length > 0 ? 'INELIGIBLE' : 'ELIGIBLE',
            rules,
          };
        }),
    };
  }

  // Answers the members and the worker's candidate checks, asked when a supervisor opens a shift
  function flushDirectory(fixture?: ComponentFixture<WeekSchedule>) {
    http()
      .match('/api/v1/members')
      .forEach((request) => request.flush(apiMembers));
    http()
      .match(isCandidateCheck)
      .forEach((request) => request.flush(workerAnswer(request.request.body as CheckBody)));
    fixture?.detectChanges();
  }

  // A new shift on that day of the week shown, with one role, its panel open, the members loaded but nobody checked
  async function addShiftUnchecked(
    fixture: ComponentFixture<WeekSchedule>,
    day: number,
    role = 'Crew chief',
  ) {
    columns(fixture)[day].querySelector<HTMLButtonElement>('.add-slot')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    chooseInDialog(fixture, role);
    press(fixture, 'Create shift');
    await fixture.whenStable();
    fixture.detectChanges();
    http()
      .match('/api/v1/members')
      .forEach((request) => request.flush(apiMembers));
    fixture.detectChanges();
  }

  function publishButton(fixture: ComponentFixture<WeekSchedule>) {
    return buttonByText(element(fixture), 'Publish schedule')!;
  }

  // "Publish" says that it is off and keeps the focus (SCRUM-216), so it is not `disabled`
  function isOff(button: HTMLButtonElement) {
    return button.getAttribute('aria-disabled') === 'true';
  }

  // A shift on 2026-11-26 (Thursday) from 00:00 to 08:00 that needs one crew member
  const thursdayNight = {
    id: 'p-thu',
    dutyDate: '2026-11-26',
    period: 'NIGHT',
    startsAt: '2026-11-26T00:00:00Z',
    endsAt: '2026-11-26T08:00:00Z',
    minimumCrew: 1,
    slots: [{ id: 's1', role: 'CREW_MEMBER', status: 'PENDING' }],
  };

  const mondayDay = {
    id: 'p-mon',
    dutyDate: '2026-11-23',
    period: 'DAY',
    startsAt: '2026-11-23T08:00:00Z',
    endsAt: '2026-11-23T20:00:00Z',
    minimumCrew: 1,
    slots: [{ id: 's2', role: 'CREW_MEMBER', status: 'PENDING' }],
  };

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T10:00:00Z'));
    await TestBed.configureTestingModule({
      imports: [WeekSchedule],
      providers: [
        ...testProviders,
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    flushDirectory();
    flushDraftRequests();
    http().verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  describe('the week selector', () => {
    it("asks for this week's piquetes and names the week by its days, with no week number", () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');

      expect(title(fixture)).toBe('This week / 23 – 29 November 2026');
      // Its text is its name (WCAG 2.5.3), with what it does at the end for a screen reader
      expect(toggle(fixture).hasAttribute('aria-label')).toBe(false);
      expect(toggle(fixture).textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'This week 23 – 29 November 2026 Choose week',
      );
      expect(toggle(fixture).getAttribute('aria-haspopup')).toBe('dialog');
      expect(toggle(fixture).classList).toContain('week-toggle--current');
      expect(element(fixture).querySelector('.week-bar')?.textContent).not.toMatch(/Week \d|Wk/);
    });

    it('goes back and forward a week with the arrows', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');

      click(fixture, '[aria-label="Previous week"]');
      flushWeek(fixture, '2026-W47');
      expect(title(fixture)).toBe('Last week / 16 – 22 November 2026');

      click(fixture, '[aria-label="Next week"]');
      flushWeek(fixture, '2026-W48');
      click(fixture, '[aria-label="Next week"]');
      flushWeek(fixture, '2026-W49');
      expect(title(fixture)).toBe('Next week / 30 Nov – 6 Dec 2026');
      expect(calendar()).toBeNull();
    });

    it('drops the answer for a week the user has already left', () => {
      const fixture = render('SUPERVISOR');
      const first = weekRequest();

      click(fixture, '[aria-label="Next week"]');
      expect(first.cancelled).toBe(true);
      flushWeek(fixture, '2026-W49');
    });

    it("opens a calendar only from the date, on the week's month, with the week chosen and focused", async () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');
      expect(calendar()).toBeNull();

      click(fixture, '.week-toggle');
      await fixture.whenStable();

      expect(toggle(fixture).getAttribute('aria-expanded')).toBe('true');
      expect(calendar()?.querySelector('.calendar-month')?.textContent?.trim()).toBe(
        'November 2026',
      );
      const rows = calendarRows();
      expect(rows.length).toBe(6);
      expect(rows[4].getAttribute('aria-label')).toBe('Week of 23 – 29 November 2026: 23 24 25 26 27 28 29');
      expect(rows[4].getAttribute('aria-pressed')).toBe('true');
      expect(document.activeElement).toBe(rows[4]);
    });

    it('chooses a week from another month in the calendar, and the calendar closes', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');
      click(fixture, '.week-toggle');

      clickInCalendar(fixture, '[aria-label="Next month"]');
      calendarRows()[1].click();
      fixture.detectChanges();
      flushWeek(fixture, '2026-W50');

      expect(title(fixture)).toBe('In 2 weeks / 7 – 13 December 2026');
      expect(calendar()).toBeNull();
      expect(document.activeElement).toBe(toggle(fixture));
    });

    it('closes the calendar with Escape or a click outside it, without changing the week', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');

      click(fixture, '.week-toggle');
      calendar()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(calendar()).toBeNull();

      click(fixture, '.week-toggle');
      document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
      fixture.detectChanges();
      expect(calendar()).toBeNull();
      expect(title(fixture)).toBe('This week / 23 – 29 November 2026');
    });
  });

  describe('the grid', () => {
    it('shows the seven days, today as the current date, and the hours every 2 hours', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');

      const headers = Array.from(element(fixture).querySelectorAll('.day-header')).map(
        (day) => day.textContent,
      );
      expect(headers).toEqual([
        'Mon 23',
        'Tue 24',
        'Wed 25',
        'Thu 26',
        'Fri 27',
        'Sat 28',
        'Sun 29',
      ]);
      expect(
        element(fixture).querySelector('.day-header--today')?.getAttribute('aria-current'),
      ).toBe('date');
      expect(element(fixture).querySelectorAll('.day-header--past').length).toBe(2);
      expect(element(fixture).querySelectorAll('.day-column--past').length).toBe(2);
      const hours = Array.from(element(fixture).querySelectorAll('.hour-label')).map(
        (hour) => hour.textContent,
      );
      expect(hours.length).toBe(12);
      expect(hours[0]).toBe('00:00');
      expect(hours[11]).toBe('22:00');
    });

    it('places a shift as a card at its hours, with how many people it has and needs', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48', [thursdayNight]);

      const card = columns(fixture)[3].querySelector<HTMLButtonElement>('.shift-card')!;
      expect(card.hasAttribute('aria-label')).toBe(false);
      expect(words(card)).toBe('Thursday 26 November 00:00 – 08:00 0 of 1 firefighter Needs 1 crew member');
      expect(card.classList).toContain('shift-card--short');
      const box = card.closest<HTMLElement>('app-shift-card')!;
      expect(box.style.top).toBe('calc(0% + 2px)');
      expect(box.style.height).toMatch(/^calc\(33\.33\d*% - 4px\)$/);
      expect(card.querySelector('button')).toBeNull();
    });

    it('greys a shift on a day that has passed', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48', [mondayDay]);

      expect(columns(fixture)[0].querySelector('.shift-card')?.classList).toContain(
        'shift-card--past',
      );
    });
  });

  describe('this week', () => {
    it('is read-only until "Edit schedule", with nothing to publish', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48', [thursdayNight]);

      expect(status(fixture)).toBe('Published');
      expect(element(fixture).querySelector('.status-dot--green')).not.toBeNull();
      expect(element(fixture).querySelectorAll('.add-slot').length).toBe(0);
      expect(element(fixture).querySelectorAll('.day-add').length).toBe(0);
      expect(isOff(publishButton(fixture))).toBe(true);

      press(fixture, 'Edit schedule');
      expect(status(fixture)).toBe('Editing · no changes yet');
      // Slots only today and later; Thursday has a slot after its night shift.
      expect(slotsPerDay(fixture)).toEqual([0, 0, 1, 1, 1, 1, 1]);
      // Monday and Tuesday have passed: no Add shift button on them either.
      expect(
        Array.from(element(fixture).querySelectorAll('.day-add')).map((button) =>
          button.getAttribute('aria-label'),
        ),
      ).toEqual([
        'Add shift on Wednesday 25 November',
        'Add shift on Thursday 26 November',
        'Add shift on Friday 27 November',
        'Add shift on Saturday 28 November',
        'Add shift on Sunday 29 November',
      ]);
      expect(buttonByText(element(fixture), 'Stop editing')).toBeDefined();

      press(fixture, 'Stop editing');
      expect(element(fixture).querySelectorAll('.add-slot').length).toBe(0);
      expect(buttonByText(element(fixture), 'Edit schedule')).toBeDefined();
    });

    it('says "No shifts yet" for an empty week', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');

      expect(status(fixture)).toBe('No shifts yet');
    });

    it('opens a shift read-only in the panel, saying why', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48', [thursdayNight, mondayDay]);

      const thursday = columns(fixture)[3].querySelector<HTMLButtonElement>('.shift-card')!;
      thursday.click();
      fixture.detectChanges();
      expect(thursday.getAttribute('aria-pressed')).toBe('true');
      expect(panel(fixture)?.textContent).toContain(
        'This week is published. Press "Edit schedule" to make changes.',
      );
      expect(panel(fixture)?.textContent).toContain('Thursday 26 November');
      expect(buttonByText(panel(fixture)!, 'Edit times and places')).toBeUndefined();
      expect(panel(fixture)?.querySelector('input')).toBeNull();
      expect(words(panel(fixture)?.querySelector('.person'))).toBe('Crew member Nobody yet Needed');

      press(fixture, 'Edit schedule');
      columns(fixture)[0].querySelector<HTMLButtonElement>('.shift-card')!.click();
      fixture.detectChanges();
      expect(panel(fixture)?.textContent).toContain(
        "This shift has already happened, so it can't be changed.",
      );
      expect(buttonByText(panel(fixture)!, 'Edit times and places')).toBeUndefined();
    });

    it('closes the panel and gives the focus back to the card', async () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48', [thursdayNight]);
      const card = columns(fixture)[3].querySelector<HTMLButtonElement>('.shift-card')!;
      card.click();
      fixture.detectChanges();

      click(fixture, '[aria-label="Close shift details"]');
      await fixture.whenStable();
      expect(panel(fixture)).toBeNull();
      expect(document.activeElement?.getAttribute('data-shift-id')).toBe('p-thu');
    });
  });

  describe('a later week', () => {
    async function nextWeek() {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');
      click(fixture, '[aria-label="Next week"]');
      flushWeek(fixture, '2026-W49');
      return fixture;
    }

    it('is always editable, with a slot over every empty day', async () => {
      const fixture = await nextWeek();

      expect(slotsPerDay(fixture)).toEqual([1, 1, 1, 1, 1, 1, 1]);
      const slot = columns(fixture)[0].querySelector('.add-slot')!;
      expect(slot.getAttribute('aria-label')).toBe('Add shift 00:00 – 24:00 on Monday');
      expect(buttonByText(element(fixture), 'Edit schedule')).toBeUndefined();
      expect(element(fixture).querySelectorAll('.day-add').length).toBe(7);
    });

    it('asks for the times and roles of a new shift, then opens it and counts the change until it is discarded', async () => {
      const fixture = await nextWeek();
      columns(fixture)[0].querySelector<HTMLButtonElement>('.add-slot')!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(dialog()?.textContent).toContain('Add shift');
      expect(dialog()?.textContent).toContain('Monday 30 November');
      const box = (name: string) =>
        [...dialog()!.querySelectorAll('mat-form-field')]
          .find((field) => field.querySelector('mat-label')?.textContent?.trim() === name)!
          .querySelector<HTMLInputElement>('input')!;
      expect(box('Start').value).toBe('08:00');
      expect(box('End').value).toBe('20:00');
      // No role is chosen yet: nothing to create.
      expect(dialog()?.querySelector('[aria-label$=" needed"]')).toBeNull();
      expect(dialog()?.textContent).toContain('Choose at least one role.');
      expect(buttonByText(dialog()!, 'Create shift')!.disabled).toBe(true);

      // A new start keeps the end.
      setValue(box('Start'), '9');
      box('Start').dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(box('End').value).toBe('20:00');
      chooseInDialog(fixture, 'Crew chief');
      chooseInDialog(fixture, 'Driver');
      chooseInDialog(fixture, 'Crew member');
      chooseInDialog(fixture, 'Driver');
      const needed = (role: string) =>
        dialog()!.querySelector<HTMLInputElement>(`[aria-label="${role} needed"]`);
      expect(needed('Driver')).toBeNull();
      expect(needed('Crew chief')!.value).toBe('1');
      setValue(needed('Crew member')!, '3a');
      fixture.detectChanges();
      expect(needed('Crew member')!.value).toBe('3');
      // 0 changes nothing: the role's button takes the role off.
      setValue(needed('Crew member')!, '0');
      needed('Crew member')!.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(needed('Crew member')!.value).toBe('3');

      press(fixture, 'Create shift');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(dialog()).toBeNull();
      const card = columns(fixture)[0].querySelector<HTMLButtonElement>('.shift-card')!;
      expect(card.textContent).toContain('09:00 – 20:00');
      expect(card.textContent).toContain('0 of 4 firefighters');
      expect(card.textContent).toContain('New');
      expect(card.getAttribute('aria-pressed')).toBe('true');
      expect(panel(fixture)?.textContent).toContain('09:00 – 20:00');
      // Before and after the new shift.
      expect(columns(fixture)[0].querySelectorAll('.add-slot').length).toBe(2);
      expect(status(fixture)).toBe('1 change not published');
      expect(element(fixture).querySelector('.status-dot--amber')).not.toBeNull();
      expect(isOff(publishButton(fixture))).toBe(false);

      press(fixture, 'Discard changes');
      expect(columns(fixture)[0].querySelector('.shift-card')).toBeNull();
      expect(panel(fixture)).toBeNull();
      expect(status(fixture)).toBe('No shifts yet');
    });

    it('assigns people role by role, and the card turns full', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0, ['Crew chief', 'Driver', 'Crew member']);
      openEditor(fixture);

      const needed = (role: string) =>
        panel(fixture)!.querySelector<HTMLInputElement>(`[aria-label="${role} needed"]`);
      expect(needed('Crew chief')!.type).toBe('text');
      expect(needed('Crew chief')!.inputMode).toBe('numeric');
      expect(needed('Crew member')!.value).toBe('1');
      setValue(needed('Crew member')!, '3a');
      fixture.detectChanges();
      expect(needed('Crew member')!.value).toBe('3');
      setValue(needed('Crew member')!, '0'); // 0 changes nothing: the role's button takes it off.
      needed('Crew member')!.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(needed('Crew member')!.value).toBe('3');
      setValue(needed('Crew member')!, '1');
      fixture.detectChanges();
      chooseRoles(fixture, 'Driver');
      expect(needed('Driver')).toBeNull();
      expect(panel(fixture)?.querySelector('[aria-pressed="false"]')?.textContent?.trim()).toBe(
        'Driver',
      );

      press(fixture, 'Done');
      expect(words(panel(fixture)?.querySelector('#offer-title'))).toMatch(/^Add a crew chief \d can come$/);
      click(fixture, '[aria-label="Assign Ana Costa as Crew chief"]');
      expect(words(panel(fixture))).toContain('1 of 2 firefighters Needs 1 crew member');
      expect(words(panel(fixture)?.querySelector('#offer-title'))).toMatch(/^Add a crew member \d can come$/);

      // Ana is on the shift now: she is no longer a candidate for another role.
      expect(
        element(fixture).querySelector('[aria-label="Assign Ana Costa as Crew member"]'),
      ).toBeNull();

      const card = () => columns(fixture)[0].querySelector<HTMLButtonElement>('.shift-card')!;
      expect(card().classList).toContain('shift-card--short');
      click(fixture, '[aria-label="Assign Beatriz Lopes as Crew member"]');
      expect(card().classList).toContain('shift-card--full');
      expect(card().textContent).toContain('2 of 2 firefighters');
      expect(card().textContent).toContain('Full');

      openRow(fixture, 'Beatriz Lopes');
      click(fixture, '[aria-label="Remove Beatriz Lopes as Crew member"]');
      expect(card().classList).toContain('shift-card--short');
    });

    // Answers every save of the draft, and gives the last week saved
    function lastSaved(): {
      shifts: { crew: unknown[]; assigned: unknown[]; driverLicenceClass?: string }[];
    } | null {
      let last = null;
      for (let round = 0; round < 20; round++) {
        const saves = http()
          .match((req) => req.method === 'PUT' && isDraftRequest(req))
          .filter((each) => !each.cancelled);
        if (saves.length === 0) {
          return last;
        }
        for (const save of saves) {
          last = save.request.body;
          save.flush({ ...save.request.body, updatedAt: '2026-11-25T10:00:00Z' });
        }
      }
      return last;
    }

    it('TC-SCRUM-168-01 a role can require a TAS for some of its people, assigned and checked apart', async () => {
      const fixture = await nextWeek();
      columns(fixture)[0].querySelector<HTMLButtonElement>('.add-slot')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      chooseInDialog(fixture, 'Driver');
      const inDialog = (label: string) =>
        dialog()!.querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
      setValue(inDialog('Driver needed')!, '2');
      fixture.detectChanges();
      expect(inDialog('Driver with TAS')).toBeNull();

      // Turned on, every driver needs a TAS, the usual ambulance crew; the supervisor makes it 1 of the 2
      inDialog('Driver requires TAS')!.click();
      fixture.detectChanges();
      expect(inDialog('Driver requires TAS')!.checked).toBe(true);
      expect(inDialog('Driver with TAS')!.value).toBe('2');
      setValue(inDialog('Driver with TAS')!, '1');
      fixture.detectChanges();
      press(fixture, 'Create shift');
      await fixture.whenStable();
      fixture.detectChanges();

      // The worker is asked once for the driver with TAS (RN02 too) and once for the other
      const checks = http().match(isCandidateCheck);
      expect(checks.map((each) => (each.request.body as CheckBody).requiresTas ?? false)).toEqual([true, false]);
      checks.forEach((each) => each.flush(workerAnswer(each.request.body as CheckBody)));
      flushDirectory(fixture);

      const places = Array.from(panel(fixture)!.querySelectorAll('.person')).map(words);
      expect(places).toEqual(['Driver with TAS Nobody yet Needed', 'Driver Nobody yet Needed']);
      expect(words(panel(fixture))).toContain('0 of 2 firefighters');
      // João's TAS has expired: he can be the other driver, not the one with TAS
      expect(element(fixture).querySelector('[aria-label="Assign João Pereira as Driver with TAS"]')).toBeNull();
      click(fixture, '[aria-label="Assign Rui Almeida as Driver with TAS"]');
      click(fixture, '[aria-label="Assign João Pereira as Driver"]');
      expect(columns(fixture)[0].querySelector('.shift-card')!.classList).toContain('shift-card--full');

      // Saved, and published later, as two groups of slots
      const saved = lastSaved()!;
      expect(saved.shifts[0].crew).toEqual(
        expect.arrayContaining([
          { role: 'DRIVER', count: 1, requiresTas: true },
          { role: 'DRIVER', count: 1 },
        ]),
      );
      expect(saved.shifts[0].assigned).toEqual([
        { role: 'DRIVER', memberId: 'm-rui', requiresTas: true },
        { role: 'DRIVER', memberId: 'm-joao' },
      ]);
    });

    it('TC-SCRUM-161-07 a Driver role can need a licence class: only members with it are offered, the others say why', async () => {
      const fixture = await nextWeek();
      columns(fixture)[0].querySelector<HTMLButtonElement>('.add-slot')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      chooseInDialog(fixture, 'Driver');

      // A labelled native select under the role's name, "Not required" by default
      const inDialog = dialog()!.querySelector<HTMLSelectElement>('select#new-shift-licence')!;
      expect(inDialog.labels![0].textContent).toContain('Licence class');
      expect(inDialog.value).toBe('');
      expect(Array.from(inDialog.options).map((option) => option.textContent!.trim())).toEqual([
        'Not required',
        'B',
        'C1',
        'C',
        'C1E',
        'CE',
      ]);
      inDialog.value = 'C';
      inDialog.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      press(fixture, 'Create shift');
      await fixture.whenStable();
      fixture.detectChanges();

      const [check] = http().match(isCandidateCheck);
      expect((check.request.body as CheckBody).licenceClass).toBe('C');
      check.flush(workerAnswer(check.request.body as CheckBody));
      flushDirectory(fixture);

      // Marta holds only class B: she is not offered, and is listed with the rule's sentence (RN03)
      expect(element(fixture).querySelector('[aria-label="Assign Marta Silva as Driver"]')).toBeNull();
      const cantCome = panel(fixture)!.querySelector('[aria-labelledby="cant-come-title"]')!;
      expect(cantCome.textContent).toContain('Marta Silva');
      expect(cantCome.textContent).toContain('No valid class C driving licence on the day of this shift.');
      click(fixture, '[aria-label="Assign Rui Almeida as Driver"]');
      expect(lastSaved()!.shifts[0].driverLicenceClass).toBe('C');

      // In the panel: "Not required" asks again without the licence, and the shift is saved without it
      openRow(fixture, 'Rui Almeida');
      click(fixture, '[aria-label="Remove Rui Almeida as Driver"]');
      openEditor(fixture);
      const inPanel = panel(fixture)!.querySelector<HTMLSelectElement>('select#driver-licence-class')!;
      expect(inPanel.labels![0].textContent).toContain('Licence class');
      expect(inPanel.value).toBe('C');
      inPanel.value = '';
      inPanel.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      const [again] = http().match(isCandidateCheck);
      expect('licenceClass' in (again.request.body as CheckBody)).toBe(false);
      again.flush(workerAnswer(again.request.body as CheckBody));
      fixture.detectChanges();
      press(fixture, 'Done');
      expect(element(fixture).querySelector('[aria-label="Assign Marta Silva as Driver"]')).not.toBeNull();
      expect('driverLicenceClass' in lastSaved()!.shifts[0]).toBe(false);
    });

    it('TC-SCRUM-168-07 more with TAS than needed, or none, is an error and the shift is not created or changed', async () => {
      const fixture = await nextWeek();
      columns(fixture)[0].querySelector<HTMLButtonElement>('.add-slot')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      chooseInDialog(fixture, 'Driver');
      const inDialog = (label: string) =>
        dialog()!.querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
      setValue(inDialog('Driver needed')!, '2');
      inDialog('Driver requires TAS')!.click();
      fixture.detectChanges();

      setValue(inDialog('Driver with TAS')!, '3');
      fixture.detectChanges();
      expect(dialog()!.textContent).toContain("With TAS can't be more than the 2 needed.");
      expect(inDialog('Driver with TAS')!.getAttribute('aria-invalid')).toBe('true');
      expect(inDialog('Driver with TAS')!.getAttribute('aria-describedby')).toBe('tas-error-DRIVER');
      expect(buttonByText(dialog()!, 'Create shift')!.disabled).toBe(true);

      setValue(inDialog('Driver with TAS')!, '0');
      fixture.detectChanges();
      expect(dialog()!.textContent).toContain('At least 1 needs a TAS.');
      expect(buttonByText(dialog()!, 'Create shift')!.disabled).toBe(true);

      // Fewer needed than with TAS is the same error
      setValue(inDialog('Driver with TAS')!, '2');
      setValue(inDialog('Driver needed')!, '1');
      fixture.detectChanges();
      expect(buttonByText(dialog()!, 'Create shift')!.disabled).toBe(true);
      setValue(inDialog('Driver needed')!, '2');
      fixture.detectChanges();
      expect(inDialog('Driver with TAS')!.getAttribute('aria-invalid')).toBe('false');
      expect(inDialog('Driver with TAS')!.hasAttribute('aria-describedby')).toBe(false);
      press(fixture, 'Create shift');
      await fixture.whenStable();
      fixture.detectChanges();
      flushDirectory(fixture);

      openEditor(fixture);
      // In the panel, a number it can't take is not saved: the box goes back to the shift's own when left
      const inPanel = (label: string) =>
        panel(fixture)!.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
      setValue(inPanel('Driver with TAS'), '5');
      fixture.detectChanges();
      expect(panel(fixture)!.textContent).toContain("With TAS can't be more than the 2 needed.");
      setValue(inPanel('Driver needed'), '1');
      fixture.detectChanges();
      inPanel('Driver needed').dispatchEvent(new Event('blur'));
      inPanel('Driver with TAS').dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(inPanel('Driver needed').value).toBe('2');
      expect(inPanel('Driver with TAS').value).toBe('2');
      expect(panel(fixture)!.textContent).not.toContain("can't be more");

      // Turned off, no driver needs a TAS
      inPanel('Driver requires TAS').click();
      fixture.detectChanges();
      flushDirectory(fixture);
      expect(panel(fixture)!.querySelector('[aria-label="Driver with TAS"]')).toBeNull();
      expect(lastSaved()!.shifts[0].crew).toEqual(expect.arrayContaining([{ role: 'DRIVER', count: 2 }]));
    });

    it("adds a shift from the day's own button, also on a day all covered and over its shifts", async () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');
      click(fixture, '[aria-label="Next week"]');
      const allDay = {
        ...mondayDay,
        id: 'p-all',
        dutyDate: '2026-11-30',
        startsAt: '2026-11-30T00:00:00Z',
        endsAt: '2026-12-01T00:00:00Z',
      };
      flushWeek(fixture, '2026-W49', [allDay]);

      // Monday is all covered: no free time, but its own button.
      expect(slotsPerDay(fixture)).toEqual([0, 1, 1, 1, 1, 1, 1]);
      click(fixture, '[aria-label="Add shift on Monday 30 November"]');
      await fixture.whenStable();
      expect(dialog()?.textContent).toContain('Monday 30 November');
      chooseInDialog(fixture, 'Driver');
      press(fixture, 'Create shift');
      await fixture.whenStable();
      fixture.detectChanges();

      const cards = columns(fixture)[0].querySelectorAll('.shift-card');
      expect(cards.length).toBe(2);
      expect(cards[1].textContent).toContain('08:00 – 20:00');
      expect(status(fixture)).toBe('1 change not published');
    });

    it('adds nothing when the dialog is cancelled, or while a time in it is wrong', async () => {
      const fixture = await nextWeek();
      columns(fixture)[2].querySelector<HTMLButtonElement>('.add-slot')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      chooseInDialog(fixture, 'Driver');
      const start = dialog()!.querySelector<HTMLInputElement>('mat-form-field input')!;
      setValue(start, 'soon');
      start.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(dialog()?.textContent).toContain('Write a time like 08:30');
      expect(buttonByText(dialog()!, 'Create shift')!.disabled).toBe(true);

      press(fixture, 'Cancel');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(dialog()).toBeNull();
      expect(columns(fixture)[2].querySelector('.shift-card')).toBeNull();
      expect(status(fixture)).toBe('No shifts yet');
    });

    it('takes a written time, not only the whole hours of the list, and says when it is not a time', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);
      openEditor(fixture);

      const box = (name: string) =>
        [...panel(fixture)!.querySelectorAll('mat-form-field')]
          .find((field) => field.querySelector('mat-label')?.textContent?.trim() === name)!
          .querySelector<HTMLInputElement>('input')!;
      const write = (name: string, text: string) => {
        setValue(box(name), text);
        box(name).dispatchEvent(new Event('blur'));
        fixture.detectChanges();
      };

      expect(box('Start').value).toBe('08:00');
      write('Start', '8:30');
      // The shift keeps its end.
      expect(box('Start').value).toBe('08:30');
      expect(box('End').value).toBe('20:00');
      expect(panel(fixture)?.textContent).toContain('08:30 – 20:00');

      write('End', '615');
      expect(box('End').value).toBe('06:15 (next day)');
      expect(panel(fixture)?.textContent).toContain('08:30 – 06:15');

      // The end keeps its time (06:15): the next day's while the start is later, the same day's once it is earlier.
      write('Start', '7');
      expect(box('End').value).toBe('06:15 (next day)');
      write('Start', '5');
      expect(box('End').value).toBe('06:15');
      write('Start', '8:30');
      expect(box('End').value).toBe('06:15 (next day)');

      write('Start', 'soon');
      expect(panel(fixture)?.textContent).toContain('Write a time like 08:30');
      expect(panel(fixture)?.textContent).toContain('08:30 – 06:15');
    });

    it('only shows the roles the shift needs, and keeps at least one', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);
      openEditor(fixture);

      const choice = (name: string) =>
        Array.from(panel(fixture)!.querySelectorAll<HTMLButtonElement>('.role-choice')).find(
          (button) => button.textContent?.trim() === name,
        )!;
      expect(panel(fixture)?.querySelector('[aria-label="Crew chief needed"]')).not.toBeNull();
      expect(panel(fixture)?.querySelector('[aria-label="Driver needed"]')).toBeNull();
      // Its only role can't be taken off.
      expect(choice('Crew chief').disabled).toBe(true);
      expect(panel(fixture)?.textContent).toContain('A shift needs at least one role.');

      chooseRoles(fixture, 'Driver');
      expect(choice('Crew chief').disabled).toBe(false);
      chooseRoles(fixture, 'Crew chief');
      expect(panel(fixture)?.querySelector('[aria-label="Crew chief needed"]')).toBeNull();
      expect(choice('Driver').disabled).toBe(true);
      expect(columns(fixture)[0].querySelector('.shift-card')?.textContent).toContain(
        '0 of 1 firefighter',
      );
    });

    it("shows who can't come during the shift and leaves them out of the candidates", async () => {
      const fixture = await nextWeek();
      // Tuesday 1 December, 08:00 to 20:00: Ana can't come all day, Sofia only until 06:00.
      await addShift(fixture, 1);

      const cantCome = panel(fixture)!.querySelector('[aria-labelledby="cant-come-title"]')!;
      expect(cantCome.textContent).toContain("1 can't come");
      expect(cantCome.textContent).toContain('Ana Costa');
      expect(cantCome.textContent).not.toContain('Sofia Martins');
      expect(
        element(fixture).querySelector('[aria-label="Assign Ana Costa as Crew chief"]'),
      ).toBeNull();
      expect(
        element(fixture).querySelector('[aria-label="Assign Rui Almeida as Crew chief"]'),
      ).not.toBeNull();
      // Inactive members and members off the active roster are never candidates (RN01).
      expect(panel(fixture)?.textContent).not.toContain('Zé Inativo');
      expect(panel(fixture)?.textContent).not.toContain('Synthetic Admin');
    });

    it('shows "Checking who can come…" until the eligibility worker answers, then only who it found eligible (SCRUM-171)', async () => {
      const fixture = await nextWeek();
      await addShiftUnchecked(fixture, 1);

      expect(panel(fixture)?.querySelector('output.candidate-check')?.textContent).toContain(
        'Checking who can come…',
      );
      expect(panel(fixture)?.querySelector('[aria-label^="Assign "]')).toBeNull();
      const check = http().expectOne(isCandidateCheck);
      expect(check.request.body).toEqual({
        startsAt: '2026-12-01T08:00:00Z',
        endsAt: '2026-12-01T20:00:00Z',
        period: 'DAY',
        role: 'CREW_CHIEF',
        otherShifts: [],
      });

      check.flush(workerAnswer(check.request.body as CheckBody));
      fixture.detectChanges();
      expect(panel(fixture)?.textContent).not.toContain('Checking who can come…');
      expect(
        element(fixture).querySelector('[aria-label="Assign Rui Almeida as Crew chief"]'),
      ).not.toBeNull();
      expect(
        element(fixture).querySelector('[aria-label="Assign Ana Costa as Crew chief"]'),
      ).toBeNull();
    });

    it('asks the worker with who is on the other shifts of the week, and offers nobody it refuses (RN05)', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);
      click(fixture, '[aria-label="Assign Rui Almeida as Crew chief"]');

      await addShiftUnchecked(fixture, 1);
      const check = http().expectOne(isCandidateCheck);
      expect(check.request.body.otherShifts).toEqual([
        { memberId: 'm-rui', startsAt: '2026-11-30T08:00:00Z', endsAt: '2026-11-30T20:00:00Z', period: 'DAY' },
      ]);
      // The worker refuses Rui for this shift (as it would for one at the same time)
      const answer = workerAnswer(check.request.body as CheckBody);
      check.flush({
        ...answer,
        candidates: answer.candidates.map((candidate) =>
          candidate.memberId === 'm-rui'
            ? { ...candidate, result: 'INELIGIBLE', rules: ['RN05'] }
            : candidate,
        ),
      });
      fixture.detectChanges();
      expect(
        element(fixture).querySelector('[aria-label="Assign Rui Almeida as Crew chief"]'),
      ).toBeNull();
      expect(
        element(fixture).querySelector('[aria-label="Assign Carlos Gomes as Crew chief"]'),
      ).not.toBeNull();
      // On another shift is not "can't come"
      expect(
        panel(fixture)?.querySelector('[aria-labelledby="cant-come-title"]')?.textContent ?? '',
      ).not.toContain('Rui Almeida');
    });

    it('says so when the worker could not be asked, and asks again on "Check again"', async () => {
      const fixture = await nextWeek();
      await addShiftUnchecked(fixture, 2);

      http()
        .expectOne(isCandidateCheck)
        .flush(null, { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();
      expect(panel(fixture)?.textContent).toContain("Couldn't check who can come.");
      expect(panel(fixture)?.querySelector('[aria-label^="Assign "]')).toBeNull();

      click(fixture, '[aria-label="Check again who can be Crew chief"]');
      expect(panel(fixture)?.textContent).toContain('Checking who can come…');
      flushDirectory(fixture);
      expect(
        element(fixture).querySelector('[aria-label="Assign Rui Almeida as Crew chief"]'),
      ).not.toBeNull();
    });

    it('says so when the members cannot be loaded', async () => {
      const fixture = await nextWeek();
      columns(fixture)[0].querySelector<HTMLButtonElement>('.add-slot')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      chooseInDialog(fixture, 'Crew chief');
      press(fixture, 'Create shift');
      await fixture.whenStable();
      fixture.detectChanges();

      http().expectOne('/api/v1/members').flush(null, { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(panel(fixture)?.textContent).toContain('Could not load the members.');
    });

    it('shows three candidates, then the rest on "Show N more"', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 2, ['Crew member']);

      const crewMember = () =>
        panel(fixture)!.querySelectorAll('[aria-label^="Assign "][aria-label$=" as Crew member"]');
      expect(crewMember().length).toBe(3);
      const more = panel(fixture)!.querySelector<HTMLButtonElement>(
        '[aria-label$="more who can be Crew member"]',
      )!;
      expect(more.textContent?.trim()).toMatch(/^Show \d+ more$/);
      more.click();
      fixture.detectChanges();
      expect(crewMember().length).toBeGreaterThan(3);
    });

    it('asks before deleting a shift; a new one deleted is no change', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);

      openEditor(fixture);
      press(fixture, 'Delete shift');
      await fixture.whenStable();
      const dialog = document.querySelector<HTMLElement>('mat-dialog-container')!;
      expect(dialog.getAttribute('role')).toBe('alertdialog');
      expect(dialog.textContent).toContain('Delete this shift?');
      expect(dialog.textContent).toContain('Monday 30 November, 08:00 – 20:00.');
      expect(dialog.textContent).not.toContain('will be taken off');

      buttonByText(dialog, 'Delete shift')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(columns(fixture)[0].querySelector('.shift-card')).toBeNull();
      expect(panel(fixture)).toBeNull();
      expect(status(fixture)).toBe('No shifts yet');
    });

    // Publish schedule, then Publish in its dialog: the week goes to the API
    async function confirmPublish(fixture: ComponentFixture<WeekSchedule>) {
      publishButton(fixture).click();
      fixture.detectChanges();
      await fixture.whenStable();
      press(fixture, 'Publish');
      await fixture.whenStable();
      fixture.detectChanges();
      return http().expectOne('/api/v1/schedule-publications');
    }

    it('TC-SCRUM-66-01 asks before publishing, sends the whole week, then shows it as members now see it', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);
      await addShift(fixture, 1);

      publishButton(fixture).click();
      fixture.detectChanges();
      await fixture.whenStable();
      const dialog = document.querySelector<HTMLElement>('mat-dialog-container')!;
      expect(dialog.textContent).toContain("Publish this week's schedule?");
      expect(dialog.textContent).toContain('30 Nov – 6 Dec 2026 · 2 unpublished changes.');

      press(fixture, 'Publish');
      await fixture.whenStable();
      fixture.detectChanges();
      const publish = http().expectOne('/api/v1/schedule-publications');
      expect(publish.request.method).toBe('POST');
      expect(publish.request.body.week).toBe('2026-W49');
      expect(publish.request.body.shifts).toEqual([
        expect.objectContaining({ key: 'new-1', id: null, dutyDate: '2026-11-30', assigned: [] }),
        expect.objectContaining({ key: 'new-2', id: null, dutyDate: '2026-12-01', assigned: [] }),
      ]);
      expect(publish.request.body.shifts[0].crew).toContainEqual({ role: 'CREW_CHIEF', count: 1 });
      expect(status(fixture)).toBe('Publishing · checking members');

      // Every member was checked and the week is published: the draft on the server goes, after the saves still on
      // their way, then the week is loaded again, as the API now has it
      publish.flush({ id: 'pub-1', week: '2026-W49', status: 'PUBLISHED', conflicts: [] });
      fixture.detectChanges();
      expect(http().match(isWeekRequest).length).toBe(0);
      const saves = http().match(isDraftRequest);
      expect(saves.map((each) => each.request.method)).toEqual(['PUT']);
      saves[0].flush({});
      const next = http().expectOne('/api/v1/schedule-drafts/2026-W49');
      expect(next.request.method).toBe('DELETE');
      next.flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      flushWeek(fixture, '2026-W49', [
        {
          id: 'p-new',
          dutyDate: '2026-11-30',
          period: 'DAY',
          startsAt: '2026-11-30T08:00:00Z',
          endsAt: '2026-11-30T20:00:00Z',
          minimumCrew: 1,
          slots: [{ id: 's-new', role: 'CREW_CHIEF', status: 'FILLED', memberId: 'm-ana' }],
        },
      ]);
      expect(status(fixture)).toBe('Published');
      expect(isOff(publishButton(fixture))).toBe(true);
      expect(element(fixture).querySelector('.tag--change')).toBeNull();
      expect(columns(fixture)[0].querySelector('.shift-card')?.textContent).toContain(
        '1 of 1 firefighter',
      );
    });

    it('TC-SCRUM-66-02 lists the conflicts when the week cannot be published, keeps the draft, and shows the shift of one', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);
      await addShift(fixture, 1);

      const publish = await confirmPublish(fixture);
      flushDirectory(fixture);
      publish.flush({
        id: 'pub-2',
        week: '2026-W49',
        status: 'BLOCKED',
        conflicts: [
          { type: 'EMPTY_SHIFT', shiftKey: 'new-1', shiftId: 'x-1', dutyDate: '2026-11-30' },
          {
            type: 'INELIGIBLE',
            shiftKey: 'new-2',
            shiftId: 'x-2',
            dutyDate: '2026-12-01',
            memberId: 'm-ana',
            role: 'CREW_CHIEF',
            rules: ['RN06'],
          },
        ],
      });
      flushWeek(fixture, '2026-W49'); // Read again: someone may have accepted a cover or a swap meanwhile
      await fixture.whenStable();

      const dialog = document.querySelector<HTMLElement>('mat-dialog-container')!;
      expect(dialog.querySelector('[mat-dialog-title]')?.textContent?.trim()).toBe(
        'The schedule has conflicts',
      );
      expect(dialog.textContent).not.toContain('Nothing was published');
      expect(dialog.querySelectorAll('.conflict').length).toBe(2);
      const conflicts = Array.from(dialog.querySelectorAll('.conflict')).map((each) =>
        each.textContent!.replace(/\s+/g, ' ').trim(),
      );
      expect(conflicts[0]).toContain('Monday 30 November');
      expect(conflicts[0]).toContain('Nobody is on this shift.');
      expect(conflicts[1]).toContain('Tuesday 1 December');
      expect(conflicts[1]).toContain(
        "Ana Costa (Crew chief) said they can't come during this shift.",
      );
      expect(status(fixture)).toBe('2 changes not published');

      buttonByText(dialog.querySelectorAll('.conflict')[1], 'Show shift')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(document.querySelector('mat-dialog-container')).toBeNull();
      expect(panel(fixture)).not.toBeNull();
      expect(
        element(fixture).querySelector('.shift-card--selected')?.getAttribute('data-shift-id'),
      ).toBe('new-2');
    });

    // A published shift on a day of 2026-W49, 08:00 to 20:00, with one driver on it
    function driverShift(id: string, dutyDate: string, memberId: string | null) {
      const status = memberId ? 'FILLED' : 'OPEN';
      return {
        id,
        dutyDate,
        period: 'DAY',
        startsAt: `${dutyDate}T08:00:00Z`,
        endsAt: `${dutyDate}T20:00:00Z`,
        minimumCrew: 1,
        slots: [{ id: `s-${id}`, role: 'DRIVER', status, ...(memberId ? { memberId } : {}) }],
      };
    }

    // The next week with these published shifts, as the supervisor opens it
    async function publishedWeek(...shifts: object[]) {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');
      click(fixture, '[aria-label="Next week"]');
      flushWeek(fixture, '2026-W49', shifts);
      return fixture;
    }

    it('TC-SCRUM-202-03 says which shift changed and who is on it now, keeps the edits, and the week can be published again', async () => {
      const fixture = await publishedWeek(
        driverShift('p-mon', '2026-11-30', 'm-rui'),
        driverShift('p-tue', '2026-12-01', 'm-rui'),
      );
      const drafts = TestBed.inject(ScheduleDraftService);
      drafts.setNeeded('2026-11-30', 'p-mon', 'CREW_MEMBER', 1);
      drafts.remove('2026-11-30', 'p-tue');
      fixture.detectChanges();

      const first = await confirmPublish(fixture);
      expect(first.request.body.seen).toEqual([
        { shiftId: 'p-mon', assigned: [{ role: 'DRIVER', memberId: 'm-rui' }] },
        { shiftId: 'p-tue', assigned: [{ role: 'DRIVER', memberId: 'm-rui' }] },
      ]);

      // Marta and João accepted Rui's covers meanwhile. The members are not loaded yet: the names come with the answer
      const onIt = (memberId: string, memberName: string) => [{ role: 'DRIVER', memberId, memberName }];
      first.flush({
        id: 'pub-3',
        week: '2026-W49',
        status: 'BLOCKED',
        conflicts: [
          {
            type: 'SHIFT_CHANGED',
            shiftKey: 'p-mon',
            shiftId: 'p-mon',
            dutyDate: '2026-11-30',
            onShift: onIt('m-marta', 'Marta Silva'),
          },
          {
            type: 'SHIFT_CHANGED',
            shiftKey: 'p-tue',
            shiftId: 'p-tue',
            dutyDate: '2026-12-01',
            onShift: onIt('m-joao', 'João Pereira'),
          },
        ],
      });
      flushWeek(fixture, '2026-W49', [
        driverShift('p-mon', '2026-11-30', 'm-marta'),
        driverShift('p-tue', '2026-12-01', 'm-joao'),
      ]);
      await fixture.whenStable();
      TestBed.inject(ApplicationRef).tick(); // The dialog takes its name from its title on the next render

      // A screen reader says the title and the whole text when the dialog opens (RNF10)
      const dialog = document.querySelector<HTMLElement>('mat-dialog-container')!;
      expect(dialog.getAttribute('role')).toBe('alertdialog');
      const text = document.getElementById(dialog.getAttribute('aria-describedby')!)!;
      const title = document.getElementById(dialog.getAttribute('aria-labelledby')!)!;
      expect(title.textContent).toBe('The week changed while you were editing');
      expect(text.textContent).toContain('Nothing was published, and your changes are still here.');
      const lines = Array.from(text.querySelectorAll('.conflict'));
      expect(lines.map((each) => each.querySelector('strong')?.textContent?.trim())).toEqual([
        'Monday 30 November, 08:00 – 20:00',
        'Tuesday 1 December, 08:00 – 20:00',
      ]);
      expect(lines.map((each) => each.querySelector('span span, strong + span')?.textContent?.trim())).toEqual([
        'On this shift now: Marta Silva (Driver). If you publish again, they stay on it with your changes.',
        'On this shift now: João Pereira (Driver). You deleted it: if you publish again, it is cancelled for them.',
      ]);
      expect(lines.map((each) => buttonByText(each, 'Show shift') !== undefined)).toEqual([true, false]);

      // The edits are still there, with Marta on the shift the supervisor changed
      buttonByText(dialog, 'Back to the schedule')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(drafts.changes('2026-11-30')).toBe(2);

      const again = await confirmPublish(fixture);
      expect(again.request.body.seen).toEqual([
        { shiftId: 'p-mon', assigned: [{ role: 'DRIVER', memberId: 'm-marta' }] },
        { shiftId: 'p-tue', assigned: [{ role: 'DRIVER', memberId: 'm-joao' }] },
      ]);
      expect(again.request.body.shifts.map((each: { id: string }) => each.id)).toEqual(['p-mon']);
      expect(again.request.body.shifts[0].assigned).toEqual([{ role: 'DRIVER', memberId: 'm-marta' }]);
      expect(again.request.body.shifts[0].crew).toContainEqual({ role: 'CREW_MEMBER', count: 1 });
      again.flush('', { status: 503, statusText: 'Service Unavailable' });
    });

    it('shows who another publication put on a shift the supervisor did not change, and then publishes with them (SCRUM-202)', async () => {
      const fixture = await publishedWeek(
        driverShift('p-mon', '2026-11-30', 'm-rui'),
        driverShift('p-tue', '2026-12-01', 'm-rui'),
      );
      const drafts = TestBed.inject(ScheduleDraftService);
      drafts.setNeeded('2026-11-30', 'p-mon', 'CREW_MEMBER', 1);
      fixture.detectChanges();

      (await confirmPublish(fixture)).flush({
        id: 'pub-5',
        week: '2026-W49',
        status: 'BLOCKED',
        conflicts: [
          {
            type: 'SHIFT_CHANGED',
            shiftKey: 'p-tue',
            shiftId: 'p-tue',
            dutyDate: '2026-12-01',
            onShift: [{ role: 'DRIVER', memberId: 'm-marta', memberName: 'Marta Silva' }],
          },
        ],
      });
      flushWeek(fixture, '2026-W49', [
        driverShift('p-mon', '2026-11-30', 'm-rui'),
        driverShift('p-tue', '2026-12-01', 'm-marta'),
      ]);
      await fixture.whenStable();

      const dialog = document.querySelector<HTMLElement>('mat-dialog-container')!;
      expect(dialog.textContent).toContain(
        'On this shift now: Marta Silva (Driver). If you publish again, they stay on it.',
      );
      buttonByText(dialog, 'Back to the schedule')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(drafts.changes('2026-11-30')).toBe(1);

      const again = await confirmPublish(fixture);
      const marta = [{ role: 'DRIVER', memberId: 'm-marta' }];
      expect(again.request.body.seen).toContainEqual({ shiftId: 'p-tue', assigned: marta });
      expect(again.request.body.shifts.find((each: { id: string }) => each.id === 'p-tue').assigned).toEqual(marta);
      again.flush('', { status: 503, statusText: 'Service Unavailable' });
    });

    it('TC-SCRUM-202-04 asks to publish again when the shift changed back while the week was checked', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);

      const publish = await confirmPublish(fixture);
      publish.flush({ id: 'pub-4', week: '2026-W49', status: 'BLOCKED', conflicts: [] });
      flushWeek(fixture, '2026-W49');
      await fixture.whenStable();

      expect(document.querySelector('mat-dialog-container')).toBeNull();
      expect(element(fixture).querySelector('output.notice')?.textContent).toContain(
        'Nothing was published; publish again.',
      );
      expect(TestBed.inject(ScheduleDraftService).changes('2026-11-30')).toBe(1);
    });

    it('TC-SCRUM-216-03 says that it is publishing, and does nothing when pressed, until the week is read again', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);
      publishButton(fixture).click(); // Twice, before the dialog has the focus: asked once
      publishButton(fixture).click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.querySelectorAll('mat-dialog-container').length).toBe(1);
      buttonByText(dialog()!, 'Publish')!.click();
      await fixture.whenStable();
      const publish = http().expectOne('/api/v1/schedule-publications');
      fixture.detectChanges();
      const busy = element(fixture).querySelector<HTMLButtonElement>('.btn-publish')!;
      const pressed = async () => {
        busy.click();
        fixture.detectChanges();
        await fixture.whenStable();
        return dialog();
      };

      expect(words(busy)).toBe('Publishing…');
      expect(isOff(busy)).toBe(true);
      expect(busy.disabled).toBe(false); // It would lose the focus
      expect(await pressed()).toBeNull();

      // Published, but the page still has the draft: publishing now would send the same week again
      publish.flush({ id: 'pub-1', week: '2026-W49', status: 'PUBLISHED', conflicts: [] });
      flushDraftRequests();
      fixture.detectChanges();
      expect(isOff(busy)).toBe(true);
      expect(await pressed()).toBeNull();

      flushWeek(fixture, '2026-W49', [driverShift('p-mon', '2026-11-30', 'm-rui')]);
      expect(words(busy)).toBe('Publish schedule');
      expect(isOff(busy)).toBe(true); // Nothing to publish
      expect(await pressed()).toBeNull();
    });

    it('TC-SCRUM-216-03 can be pressed again when the week was published but could not be read', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);
      (await confirmPublish(fixture)).flush({ id: 'pub-1', week: '2026-W49', status: 'PUBLISHED', conflicts: [] });
      flushDraftRequests();
      flushWeek(fixture, '2026-W49', '', { status: 503, statusText: 'Service Unavailable' });

      expect(words(publishButton(fixture))).toBe('Publish schedule');
      expect(isOff(publishButton(fixture))).toBe(false);
    });

    it('says so when the week could not be sent, and keeps the draft', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);

      const publish = await confirmPublish(fixture);
      publish.flush('', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();

      expect(element(fixture).textContent).toContain(
        'Could not publish the week. Nothing was published; try again.',
      );
      expect(status(fixture)).toBe('1 change not published');
      expect(isOff(publishButton(fixture))).toBe(false);
    });

    it('keeps the changes when the supervisor looks at another week and comes back', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);

      click(fixture, '[aria-label="Previous week"]');
      flushWeek(fixture, '2026-W48');
      click(fixture, '[aria-label="Next week"]');
      flushWeek(fixture, '2026-W49', [thursdayNight]);

      expect(status(fixture)).toBe('1 change not published');
      expect(columns(fixture)[0].querySelector('.shift-card')?.textContent).toContain('New');
    });

    it('TC-SCRUM-65-25 finds the week as it was left, saved on the server, after a reload or on another device', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');
      click(fixture, '[aria-label="Next week"]');
      flushWeek(fixture, '2026-W49', [], undefined, {
        week: '2026-W49',
        updatedAt: '2026-11-25T09:00:00Z',
        shifts: [
          {
            key: 'new-1',
            id: null,
            dutyDate: '2026-12-01',
            period: 'DAY',
            startsAt: '2026-12-01T08:00:00Z',
            endsAt: '2026-12-01T20:00:00Z',
            crew: [{ role: 'CREW_CHIEF', count: 1 }],
            assigned: [{ role: 'CREW_CHIEF', memberId: 'm-ana' }],
          },
        ],
      });

      expect(status(fixture)).toBe('1 change not published');
      const card = columns(fixture)[1].querySelector('.shift-card');
      expect(card?.textContent).toContain('New');
      expect(card?.textContent).toContain('1 of 1 firefighter');
    });

    it('TC-SCRUM-170-01 saves each change on the server, and "Discard changes" takes the saved draft away', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);

      const save = http().expectOne('/api/v1/schedule-drafts/2026-W49');
      expect(save.request.method).toBe('PUT');
      expect(save.request.body.shifts).toEqual([
        expect.objectContaining({ key: 'new-1', id: null, dutyDate: '2026-11-30' }),
      ]);
      save.flush({ ...save.request.body, updatedAt: '2026-11-25T10:00:00Z' });

      press(fixture, 'Discard changes');
      const discard = http().expectOne('/api/v1/schedule-drafts/2026-W49');
      expect(discard.request.method).toBe('DELETE');
      discard.flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(status(fixture)).toBe('No shifts yet');
    });

    describe('"Discard changes" with more than one change (SCRUM-221)', () => {
      const drafts = (method: string) =>
        http().match((req) => req.method === method && req.url === '/api/v1/schedule-drafts/2026-W49');
      const cards = (fixture: ComponentFixture<WeekSchedule>) => element(fixture).querySelectorAll('.shift-card').length;

      async function closed(fixture: ComponentFixture<WeekSchedule>, answer: string) {
        press(fixture, answer);
        await fixture.whenStable();
        fixture.detectChanges();
        expect(dialog()).toBeNull();
      }

      it('TC-SCRUM-221-12 asks first: "Keep editing" loses nothing, and "Discard" goes back to the published week', async () => {
        const fixture = await nextWeek();
        await addShift(fixture, 0);
        await addShift(fixture, 1);
        flushDraftRequests();

        press(fixture, 'Discard changes');
        press(fixture, 'Discard changes'); // Pressed twice before the question has the focus
        expect(document.querySelectorAll('mat-dialog-container').length).toBe(1);
        expect(dialog()!.getAttribute('role')).toBe('alertdialog');
        expect(dialog()!.querySelector('h2')?.textContent).toBe('Discard 2 changes?');
        expect(dialog()!.textContent).toContain("30 Nov – 6 Dec 2026 goes back to what members see now. You can't undo this.");
        expect(Array.from(dialog()!.querySelectorAll('button'), (each) => each.textContent?.trim())).toEqual(['Keep editing', 'Discard']);
        expect(drafts('DELETE')).toEqual([]);

        await closed(fixture, 'Keep editing');
        expect(drafts('DELETE')).toEqual([]);
        expect(status(fixture)).toBe('2 changes not published');
        expect(cards(fixture)).toBe(2);

        press(fixture, 'Discard changes');
        await closed(fixture, 'Discard');
        const discard = drafts('DELETE');
        expect(discard).toHaveLength(1);
        discard[0].flush(null, { status: 204, statusText: 'No Content' });
        fixture.detectChanges();
        expect(status(fixture)).toBe('No shifts yet');
        expect(cards(fixture)).toBe(0);
      });

      it('TC-SCRUM-221-13 with one change there is nothing to ask', async () => {
        const fixture = await nextWeek();
        await addShift(fixture, 0);
        flushDraftRequests();

        press(fixture, 'Discard changes');
        expect(dialog()).toBeNull();
        expect(status(fixture)).toBe('No shifts yet');
        flushDraftRequests();
      });
    });

    it('says so when a change could not be saved on the server, and keeps it on this device', async () => {
      const fixture = await nextWeek();
      await addShift(fixture, 0);

      http()
        .expectOne('/api/v1/schedule-drafts/2026-W49')
        .flush('', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();

      expect(element(fixture).querySelector('.save-failed')?.textContent).toContain(
        'Your latest changes could not be saved.',
      );
      expect(status(fixture)).toBe('1 change not published');
    });
  });

  describe('shift presence confirmation', () => {
    const confirmedSlotShift = {
      id: 'p-confirm',
      dutyDate: '2026-11-26',
      period: 'DAY',
      startsAt: '2026-11-26T08:00:00Z',
      endsAt: '2026-11-26T20:00:00Z',
      minimumCrew: 1,
      slots: [
        {
          id: 'slot-1',
          role: 'CREW_MEMBER',
          status: 'FILLED',
          memberId: '00000000-0000-4000-8000-000000000001',
          presenceStatus: 'UNCONFIRMED',
        },
      ],
    };

    // "I can't come" asks first; this answers the question
    async function confirmCannotCome(fixture: ComponentFixture<WeekSchedule>, button = "I can't come") {
      await fixture.whenStable();
      buttonByText(dialog()!, button)!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('lets a member confirm coming or not coming and reloads the week', async () => {
      const fixture = render('MEMBER');
      flushWeek(fixture, '2026-W48', [confirmedSlotShift]);

      click(fixture, '[data-shift-id="p-confirm"]');
      click(fixture, 'button.confirm-coming');

      const comingReq = http().expectOne({ method: 'POST', url: '/api/v1/slots/slot-1/presence' });
      expect(comingReq.request.body).toEqual({ decision: 'COMING' });
      comingReq.flush({
        slotId: 'slot-1',
        presenceStatus: 'COMING',
        slotStatus: 'FILLED',
        slotFreed: false,
      });
      fixture.detectChanges();

      expect(words(panel(fixture)?.querySelector('.person--me'))).toContain('Coming');
      expect(panel(fixture)?.querySelector('button.confirm-coming')).toBeNull();
      flushWeek(fixture, '2026-W48', [confirmedSlotShift]);

      click(fixture, '[data-shift-id="p-confirm"]');
      click(fixture, 'button.confirm-cannot-come');
      await confirmCannotCome(fixture);

      const cannotReq = http().expectOne({ method: 'POST', url: '/api/v1/slots/slot-1/presence' });
      expect(cannotReq.request.body).toEqual({ decision: 'CANNOT_COME' });
      cannotReq.flush({
        slotId: 'slot-1',
        presenceStatus: 'CANNOT_COME',
        slotStatus: 'OPEN',
        slotFreed: true,
      });
      fixture.detectChanges();

      expect(panel(fixture)?.textContent).toContain("Can't come");
      flushWeek(fixture, '2026-W48', [confirmedSlotShift]);
    });

    it('shows a coming answer loaded with the week, and does not ask "I\'m coming" again', () => {
      const coming = {
        ...confirmedSlotShift,
        slots: [{ ...confirmedSlotShift.slots[0], presenceStatus: 'COMING' as const }],
      };
      const fixture = render('MEMBER');
      flushWeek(fixture, '2026-W48', [coming]);

      click(fixture, '[data-shift-id="p-confirm"]');

      expect(words(panel(fixture)?.querySelector('.person--me'))).toContain('Coming');
      expect(panel(fixture)?.querySelector('button.confirm-coming')).toBeNull();
      expect(panel(fixture)?.querySelector('button.confirm-cannot-come')).not.toBeNull();
      expect(panel(fixture)?.querySelector('button.ask-swap')).not.toBeNull();
    });

    it('ignores duplicate clicks while in-flight and allows supervisor confirmation', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48', [confirmedSlotShift]);

      click(fixture, '[data-shift-id="p-confirm"]');
      openRow(fixture, 'Crew member');
      const btn = panel(fixture)!.querySelector<HTMLButtonElement>('button.confirm-coming')!;
      expect(words(btn)).toMatch(/^Mark as coming/);
      btn.click();
      btn.click();
      fixture.detectChanges();

      const requests = http().match({ method: 'POST', url: '/api/v1/slots/slot-1/presence' });
      expect(requests.length).toBe(1);

      requests[0].flush({
        slotId: 'slot-1',
        presenceStatus: 'COMING',
        slotStatus: 'FILLED',
        slotFreed: false,
      });
      fixture.detectChanges();

      expect(words(panel(fixture)?.querySelector('.person'))).toContain('Coming');
      flushWeek(fixture, '2026-W48', [confirmedSlotShift]);
    });

    it('shows an error alert when confirming presence fails', () => {
      const fixture = render('MEMBER');
      flushWeek(fixture, '2026-W48', [confirmedSlotShift]);

      click(fixture, '[data-shift-id="p-confirm"]');
      click(fixture, 'button.confirm-coming');

      const req = http().expectOne({ method: 'POST', url: '/api/v1/slots/slot-1/presence' });
      req.flush('fail', { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();

      expect(panel(fixture)?.querySelector('[role="alert"]')?.textContent).toContain(
        'Could not send your answer.',
      );
    });

    it('TC-SCRUM-172-01 says only the member on the shift can confirm when the API refuses (403)', async () => {
      const fixture = render('MEMBER');
      flushWeek(fixture, '2026-W48', [confirmedSlotShift]);

      click(fixture, '[data-shift-id="p-confirm"]');
      click(fixture, 'button.confirm-cannot-come');
      await confirmCannotCome(fixture);

      const req = http().expectOne({ method: 'POST', url: '/api/v1/slots/slot-1/presence' });
      req.flush(null, { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();

      expect(panel(fixture)?.querySelector('[role="alert"]')?.textContent).toContain(
        'Only the member on this shift can confirm it.',
      );
    });

    it('hides confirmation buttons for another member who does not own the slot', () => {
      const otherMemberShift = {
        ...confirmedSlotShift,
        id: 'p-other',
        slots: [
          {
            id: 'slot-other',
            role: 'CREW_MEMBER',
            status: 'FILLED',
            memberId: '99999999-9999-4999-8999-999999999999',
            presenceStatus: null,
          },
        ],
      };
      const fixture = render('MEMBER');
      flushWeek(fixture, '2026-W48', [otherMemberShift]);

      click(fixture, '[data-shift-id="p-other"]');
      expect(panel(fixture)?.querySelector('button.confirm-coming')).toBeNull();
      expect(panel(fixture)?.querySelector('button.confirm-cannot-come')).toBeNull();
      expect(panel(fixture)?.querySelector('button.ask-swap')).toBeNull();
    });

    it('TC-SCRUM-68 asks a colleague to swap the member\'s own published shift', async () => {
      const fixture = render('MEMBER');
      flushWeek(fixture, '2026-W48', [confirmedSlotShift]);

      click(fixture, '[data-shift-id="p-confirm"]');
      const ask = panel(fixture)?.querySelector<HTMLButtonElement>('button.ask-swap');
      expect(ask?.textContent).toContain('Ask to swap');
      ask!.click();
      fixture.detectChanges();
      await fixture.whenStable();

      const options = http().expectOne(
        (req) => req.method === 'GET' && req.url === '/api/v1/swaps/options',
      );
      expect(options.request.params.get('slotId')).toBe('slot-1');
      options.flush([
        {
          slotId: 'slot-2',
          memberId: 'm-2',
          memberName: 'Synthetic Colleague',
          role: 'CREW_MEMBER',
          startsAt: '2026-12-01T08:00:00Z',
          endsAt: '2026-12-01T20:00:00Z',
        },
      ]);
      http().expectOne({ method: 'GET', url: '/api/v1/swaps' }).flush([]);
      fixture.detectChanges();
      await fixture.whenStable();

      const dialog = document.querySelector<HTMLElement>('mat-dialog-container');
      expect(dialog?.textContent).toContain('Ask Synthetic Colleague');
      dialog?.querySelector<HTMLButtonElement>('button.ask-colleague')?.click();
      const asked = http().expectOne({ method: 'POST', url: '/api/v1/swaps' });
      expect(asked.request.body).toEqual({ requesterSlotId: 'slot-1', colleagueSlotId: 'slot-2' });
      asked.flush({ id: 'swap-1', status: 'PENDING' });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.querySelector('mat-dialog-container')?.textContent).toContain(
        "They'll see both shifts",
      );
      press(fixture, 'Close');
    });
  });

  describe('a member, in My Shifts or the weekly schedule (SCRUM-67)', () => {
    const ME = '00000000-0000-4000-8000-000000000001';
    const OTHER = '99999999-9999-4999-8999-999999999999';

    // A published shift on a day of this week, its slots held as given
    function published(id: string, date: string, slots: object[]) {
      return {
        id,
        dutyDate: date,
        period: 'DAY',
        startsAt: `${date}T08:00:00Z`,
        endsAt: `${date}T20:00:00Z`,
        minimumCrew: slots.length,
        slots,
      };
    }

    const mine = published('p-mine', '2026-11-26', [
      { id: 'm1', role: 'DRIVER', status: 'FILLED', memberId: ME, memberName: 'Synthetic Member' },
      { id: 'm2', role: 'CREW_MEMBER', status: 'FILLED', memberId: OTHER, memberName: 'Rita Colega' },
    ]);
    const theirs = published('p-theirs', '2026-11-27', [
      { id: 't1', role: 'CREW_MEMBER', status: 'FILLED', memberId: OTHER, memberName: 'Rita Colega' },
    ]);
    const mineWithTas = published('p-tas', '2026-11-28', [
      { id: 'a1', role: 'CREW_CHIEF', status: 'FILLED', requiresTas: true, memberId: ME, memberName: 'Synthetic Member' },
    ]);

    function renderMine(role = 'MEMBER') {
      signInAs(role);
      const fixture = TestBed.createComponent(WeekSchedule);
      fixture.componentRef.setInput('mine', true);
      fixture.detectChanges();
      return fixture;
    }

    function cardIds(fixture: ComponentFixture<WeekSchedule>) {
      return Array.from(element(fixture).querySelectorAll('.shift-card')).map((card) =>
        card.getAttribute('data-shift-id'),
      );
    }

    it("TC-SCRUM-67-01 My Shifts shows only the member's shifts, each with their role; the weekly schedule shows all", () => {
      const fixture = renderMine();
      flushWeek(fixture, '2026-W48', [mine, theirs, mineWithTas]);

      expect(cardIds(fixture)).toEqual(['p-mine', 'p-tas']);
      const cards = Array.from(element(fixture).querySelectorAll<HTMLElement>('.shift-card'));
      expect(cards[0].querySelector('.tag--mine')?.textContent).toBe('You · Driver');
      expect(words(cards[0])).toContain('You · Driver');
      expect(cards[1].querySelector('.tag--mine')?.textContent).toBe('You · Crew chief with TAS');
      expect(columns(fixture)[3].textContent).toContain('08:00');

      fixture.componentRef.setInput('mine', false);
      fixture.detectChanges();
      expect(cardIds(fixture)).toEqual(['p-mine', 'p-theirs', 'p-tas']);
      expect(element(fixture).querySelector('[data-shift-id="p-theirs"] .tag--mine')).toBeNull();
    });

    it("shows who is on a shift by name, the member's own row in another colour, without asking for the members", () => {
      const fixture = renderMine();
      flushWeek(fixture, '2026-W48', [mine]);

      click(fixture, '[data-shift-id="p-mine"]');
      const people = Array.from(panel(fixture)!.querySelectorAll<HTMLElement>('.person'));
      expect(people.map((person) => person.textContent)).toEqual([
        expect.stringContaining('Synthetic Member'),
        expect.stringContaining('Rita Colega'),
      ]);
      expect(people[0].classList).toContain('person--me');
      expect(people[0].querySelector('.you-tag')?.textContent).toBe('You');
      expect(people[1].classList).not.toContain('person--me');
      expect(people[1].querySelector('.you-tag')).toBeNull();
      expect(panel(fixture)!.textContent).not.toContain('Unknown member');
      expect(http().match(isDirectoryRequest).length).toBe(0);
    });

    it('marks the own row in a shift of the weekly schedule too', () => {
      signInAs('MEMBER');
      const fixture = TestBed.createComponent(WeekSchedule);
      fixture.detectChanges();
      flushWeek(fixture, '2026-W48', [mine, theirs]);

      click(fixture, '[data-shift-id="p-theirs"]');
      expect(panel(fixture)!.textContent).toContain('Rita Colega');
      expect(panel(fixture)!.querySelector('.person--me')).toBeNull();

      click(fixture, '[data-shift-id="p-mine"]');
      expect(panel(fixture)!.querySelector('.person--me')?.textContent).toContain('Synthetic Member');
    });

    it('on a phone, says when the member has no shift in the week, and offers the weekly schedule', () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      try {
        const fixture = renderMine();
        // Nothing is said before the week has loaded
        expect(element(fixture).textContent).not.toContain('You have no shifts this week.');

        flushWeek(fixture, '2026-W48', [theirs]);
        expect(cardIds(fixture)).toEqual([]);
        expect(element(fixture).textContent).toContain('You have no shifts this week.');
        // The week itself is published, only none of it is the member's
        expect(status(fixture)).toContain('Published');

        const asked = vi.fn();
        fixture.componentInstance.showWeek.subscribe(asked);
        press(fixture, 'See the weekly schedule');
        expect(asked).toHaveBeenCalledTimes(1);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    // SCRUM-67 asked for the empty grid and no message. The PO decided on 29 December 2026 that a computer says it too
    it('TC-SCRUM-182-39 on a desktop, says when the member has no shift in the week, in the place of an empty grid', () => {
      const fixture = renderMine();
      expect(status(fixture)).toBe('Loading…');
      expect(element(fixture).querySelector('.none-mine')).toBeNull();

      flushWeek(fixture, '2026-W48', [theirs]);
      expect(status(fixture)).not.toBe('Loading…');
      expect(words(element(fixture).querySelector('.none-mine p'))).toBe('You have no shifts this week.');
      expect(columns(fixture)).toHaveLength(0);

      const asked = vi.fn();
      fixture.componentInstance.showWeek.subscribe(asked);
      press(fixture, 'See the weekly schedule');
      expect(asked).toHaveBeenCalledTimes(1);
      fixture.componentRef.setInput('mine', false);
      fixture.detectChanges();
      expect(element(fixture).querySelector('.none-mine')).toBeNull();
      expect(columns(fixture)).toHaveLength(7);
      expect(cardIds(fixture)).toEqual(['p-theirs']);
    });

    it.each([
      [503, 'Escala is not answering. Try again in a moment.'],
      [0, 'There is no network. Check it, then try again.'],
    ])('TC-SCRUM-182-39 on a desktop, a week that did not load (%i) never says that there are no shifts', (code, why) => {
      const fixture = renderMine();
      flushWeek(fixture, '2026-W48', 'fail', { status: code, statusText: 'Failed' });
      expect(words(element(fixture).querySelector('[role="alert"]'))).toBe(`Could not load the week's schedule. ${why}`);
      expect(status(fixture)).toBe('Not loaded');
      expect(element(fixture).querySelector('.none-mine')).toBeNull();
      expect(columns(fixture)).toHaveLength(0);

      press(fixture, 'Try again');
      expect(status(fixture)).toBe('Loading…');
      expect(element(fixture).querySelector('.none-mine')).toBeNull();
      flushWeek(fixture, '2026-W48', [theirs]);
      expect(element(fixture).querySelector('.none-mine')).not.toBeNull();
    });

    describe('TC-SCRUM-221-22 a week seen before in this visit, while it is read again', () => {
      const away = (fixture: ComponentFixture<WeekSchedule>) => {
        click(fixture, '[aria-label="Next week"]');
        flushWeek(fixture, '2026-W49');
        click(fixture, '[aria-label="Previous week"]');
      };

      it.each(['MEMBER', 'SUPERVISOR'])('%s: it was empty, and "No shifts yet" is not said before it is known', (role) => {
        const fixture = render(role);
        flushWeek(fixture, '2026-W48');
        expect(status(fixture)).toBe('No shifts yet');
        away(fixture);
        expect(status(fixture)).toBe('Loading…');
        flushWeek(fixture, '2026-W48', [theirs]); // Published meanwhile
        expect(status(fixture)).toBe('Published');
      });

      it('the shifts it had stay on the page, and it says that it is loading', () => {
        const fixture = render('MEMBER');
        flushWeek(fixture, '2026-W48', [mine, theirs]);
        away(fixture);
        expect(cardIds(fixture)).toEqual(['p-mine', 'p-theirs']);
        expect(status(fixture)).toBe('Loading…');
        expect(element(fixture).querySelector('.week-status--green')).toBeNull();
        flushWeek(fixture, '2026-W48', [theirs]);
        expect(cardIds(fixture)).toEqual(['p-theirs']);
        expect(status(fixture)).toBe('Published');
      });

      it('on the screen with none of their shifts, when a notification says that it changed', () => {
        const fixture = renderMine();
        flushWeek(fixture, '2026-W48');
        expect(words(element(fixture).querySelector('.none-mine p'))).toBe('You have no shifts this week.');
        TestBed.inject(RosterChanges).changed.next();
        fixture.detectChanges();
        // In the same place: the page does not jump when there is still nothing
        expect(words(element(fixture).querySelector('.none-mine p'))).toBe('Loading…');
        expect(status(fixture)).toBe('Loading…');
        flushWeek(fixture, '2026-W48', [mine]);
        expect(cardIds(fixture)).toEqual(['p-mine']);
      });

      it('it was empty and can not be read again: "Not loaded", as nobody knows whether it has shifts now', () => {
        const fixture = renderMine();
        flushWeek(fixture, '2026-W48');
        localStorage.clear(); // No copy of the week on the device
        TestBed.inject(RosterChanges).changed.next();
        flushWeek(fixture, '2026-W48', '', { status: 503, statusText: 'Service Unavailable' });
        expect(status(fixture)).toBe('Not loaded');
        expect(element(fixture).querySelector('.none-mine')).toBeNull();
      });
    });

    it('TC-SCRUM-221-07 on a desktop, the weekly schedule with nothing published says so, and never before it is here', () => {
      const fixture = render('MEMBER');
      expect(columns(fixture)).toHaveLength(7); // As before, while it loads
      expect(element(fixture).querySelector('.empty-week')).toBeNull();

      flushWeek(fixture, '2026-W48', []);
      expect(words(element(fixture).querySelector('.empty-week'))).toBe('No shifts are published for this week yet.');
      expect(columns(fixture)).toHaveLength(0);

      click(fixture, '[aria-label="Previous week"]');
      flushWeek(fixture, '2026-W47', []);
      expect(words(element(fixture).querySelector('.empty-week'))).toBe('There were no shifts in this week.');
    });

    it('TC-SCRUM-221-07 the supervisor keeps the empty grid, where the shifts are added', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48', []);
      expect(columns(fixture)).toHaveLength(7);
      expect(element(fixture).querySelector('.empty-week')).toBeNull();
    });

    it('never filters the week for the supervisor', () => {
      const fixture = renderMine('SUPERVISOR');
      flushWeek(fixture, '2026-W48', [mine, theirs]);

      expect(cardIds(fixture)).toEqual(['p-mine', 'p-theirs']);
      expect(element(fixture).querySelector('.tag--mine')).toBeNull();
      expect(element(fixture).textContent).not.toContain('You have no shifts this week.');
    });

    it("lists only the member's days on a phone", () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      try {
        const fixture = renderMine();
        // Both answered: a shift still to answer is above the days (TC-SCRUM-184-01)
        const answered = [mine, mineWithTas].map((shift) => ({
          ...shift,
          slots: shift.slots.map((slot) => ({ ...slot, presenceStatus: 'COMING' })),
        }));
        flushWeek(fixture, '2026-W48', [...answered, theirs]);

        const days = Array.from(element(fixture).querySelectorAll<HTMLElement>('.day-list-item'));
        expect(days.map((day) => day.getAttribute('aria-label'))).toEqual([
          'Thursday 26 November',
          'Saturday 28 November',
        ]);
        expect(days[0].querySelector('.tag--mine')?.textContent).toBe('You · Driver');
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });

  describe('a past week', () => {
    it("can't be changed", () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48');
      click(fixture, '[aria-label="Previous week"]');
      flushWeek(fixture, '2026-W47');

      expect(status(fixture)).toBe("Past week · can't be changed");
      expect(isOff(publishButton(fixture))).toBe(true);
      expect(buttonByText(element(fixture), 'Edit schedule')).toBeUndefined();
      expect(element(fixture).querySelectorAll('.add-slot').length).toBe(0);
    });
  });

  it("never shows a member the supervisor's unpublished changes made on this device", async () => {
    const supervisor = render('SUPERVISOR');
    flushWeek(supervisor, '2026-W48');
    click(supervisor, '[aria-label="Next week"]');
    flushWeek(supervisor, '2026-W49');
    await addShift(supervisor, 1);
    expect(element(supervisor).querySelectorAll('.shift-card').length).toBe(1);
    supervisor.destroy();

    // The supervisor signs out and a member signs in, without the page being reloaded.
    signInAs('MEMBER');
    TestBed.inject(AuthService).session.set(JSON.parse(localStorage.getItem(SESSION_KEY)!));
    const member = TestBed.createComponent(WeekSchedule);
    member.detectChanges();
    flushWeek(member, '2026-W48');
    click(member, '[aria-label="Next week"]');
    flushWeek(member, '2026-W49');

    expect(element(member).querySelectorAll('.shift-card').length).toBe(0);
    expect(element(member).textContent).not.toContain('unpublished');
  });

  it('TC-SCRUM-65-25 never asks for a draft for a member: they see the week as last published', () => {
    const fixture = render('MEMBER');
    weekRequest().flush([thursdayNight]);
    fixture.detectChanges();

    expect(http().match(isDraftRequest).length).toBe(0);
    expect(columns(fixture)[3].querySelector('.shift-card')).not.toBeNull();
  });

  it('gives a member neither "Edit schedule" nor "Publish schedule"', () => {
    const fixture = render('MEMBER');
    flushWeek(fixture, '2026-W48', [thursdayNight]);

    expect(buttonByText(element(fixture), 'Edit schedule')).toBeUndefined();
    expect(buttonByText(element(fixture), 'Publish schedule')).toBeUndefined();
    click(fixture, '[aria-label="Next week"]');
    flushWeek(fixture, '2026-W49');
    expect(element(fixture).querySelectorAll('.add-slot').length).toBe(0);

    // A member opens a shift without asking for the members or who can't come (supervisor only).
    click(fixture, '[aria-label="Previous week"]');
    flushWeek(fixture, '2026-W48', [thursdayNight]);
    click(fixture, '[data-shift-id="p-thu"]');
    expect(http().match(isDirectoryRequest).length).toBe(0);
  });

  describe('on a phone', () => {
    beforeEach(() => {
      // Narrower than 64rem: the media query for a desktop does not match.
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
    });

    afterEach(() => vi.unstubAllGlobals());

    it('lists the days, each with its shifts in order and a night shift only on its first day', () => {
      const fixture = render('SUPERVISOR');
      const tuesdayNight = {
        ...mondayDay,
        id: 'p-tue',
        dutyDate: '2026-11-24',
        startsAt: '2026-11-24T20:00:00Z',
        endsAt: '2026-11-25T08:00:00Z',
      };
      flushWeek(fixture, '2026-W48', [thursdayNight, tuesdayNight]);

      expect(columns(fixture)).toEqual([]);
      const days = () => Array.from(element(fixture).querySelectorAll<HTMLElement>('.day-list-item'));
      // The days that have passed are behind a button
      expect(days().map((day) => day.getAttribute('aria-label'))[0]).toBe('Wednesday 25 November');
      expect(days()[0].querySelector('.shift-card')).toBeNull();
      expect(days()[0].textContent).toContain('No shifts yet.');
      expect(words(days()[0].querySelector('h3'))).toBe('Today, Wednesday 25');
      expect(words(days()[1].querySelector('.shift-card'))).toContain('00:00 – 08:00');

      press(fixture, 'Show 2 earlier days');
      const earlier = days().slice(-2);
      expect(earlier.map((day) => day.getAttribute('aria-label'))).toEqual([
        'Monday 23 November',
        'Tuesday 24 November',
      ]);
      expect(words(earlier[1].querySelector('.shift-card'))).toContain('20:00 – 08:00');
      press(fixture, 'Hide earlier days');
      expect(days().length).toBe(5);
    });

    // Someone else published what the supervisor was about to: with nothing left to publish, "Publish" goes away on a phone
    for (const read of ['before', 'after'] as const) {
      it(`TC-SCRUM-216-01 goes to the week when "Publish" is gone, read again ${read} the message is closed`, async () => {
        const fixture = render('SUPERVISOR');
        flushWeek(fixture, '2026-W48');
        click(fixture, '[aria-label="Next week"]');
        const onIt = (memberId: string) => ({
          ...mondayDay,
          id: 'p-mon',
          dutyDate: '2026-11-30',
          startsAt: '2026-11-30T08:00:00Z',
          endsAt: '2026-11-30T20:00:00Z',
          slots: [{ id: 's-mon', role: 'DRIVER', status: 'FILLED', memberId }],
        });
        flushWeek(fixture, '2026-W49', [onIt('m-rui')]);
        const drafts = TestBed.inject(ScheduleDraftService);
        drafts.unassign('2026-11-30', 'p-mon', 'DRIVER', 'm-rui');
        drafts.assign('2026-11-30', 'p-mon', 'DRIVER', 'm-marta');
        fixture.detectChanges();

        const publish = () => element(fixture).querySelector<HTMLButtonElement>('.btn-publish');
        publish()!.focus();
        publish()!.click();
        fixture.detectChanges();
        await fixture.whenStable();
        buttonByText(dialog()!, 'Publish')!.click();
        await fixture.whenStable();
        fixture.detectChanges();
        http()
          .expectOne('/api/v1/schedule-publications')
          .flush({
            id: 'pub-6',
            week: '2026-W49',
            status: 'BLOCKED',
            conflicts: [
              {
                type: 'SHIFT_CHANGED',
                shiftKey: 'p-mon',
                shiftId: 'p-mon',
                dutyDate: '2026-11-30',
                onShift: [{ role: 'DRIVER', memberId: 'm-marta', memberName: 'Marta Silva' }],
              },
            ],
          });
        await fixture.whenStable();
        const close = async () => {
          buttonByText(dialog()!, 'Back to the schedule')!.click();
          await vi.waitFor(() => expect(dialog()).toBeNull());
          await fixture.whenStable(); // The focus moves on the render after the message is gone
        };
        const readAgain = async () => {
          flushWeek(fixture, '2026-W49', [onIt('m-marta')]);
          await fixture.whenStable();
        };

        if (read === 'before') {
          await readAgain();
          await close();
        } else {
          await close();
          expect(document.activeElement).toBe(publish());
          await readAgain();
        }
        expect(publish()).toBeNull();
        expect(document.activeElement).toBe(element(fixture).querySelector('.week-grid'));
      });
    }

    it("shows today's shifts first in this week, and not in another week", () => {
      const fixture = render('SUPERVISOR');
      const wednesday = {
        ...thursdayNight,
        id: 'p-wed',
        dutyDate: '2026-11-25',
        startsAt: '2026-11-25T08:00:00Z',
        endsAt: '2026-11-25T20:00:00Z',
      };
      flushWeek(fixture, '2026-W48', [thursdayNight, wednesday]);

      const first = element(fixture).querySelector<HTMLElement>('.day-list-item')!;
      expect(words(first.querySelector('h3'))).toBe('Today, Wednesday 25');
      expect(first.querySelector('h3')?.getAttribute('aria-current')).toBe('date');
      expect(first.querySelector('.shift-card')?.getAttribute('data-shift-id')).toBe('p-wed');
      // Each shift once
      expect(element(fixture).querySelectorAll('.shift-card').length).toBe(2);

      click(fixture, '[aria-label="Next week"]');
      flushWeek(fixture, '2026-W49');
      expect(element(fixture).textContent).not.toContain('Today');
      // A later week can always change: each day has its own Add shift button.
      expect(element(fixture).querySelectorAll('.day-list .day-add').length).toBe(7);
    });

    it('opens the shift in a sheet that a tap outside or Escape closes', () => {
      const fixture = render('SUPERVISOR');
      flushWeek(fixture, '2026-W48', [thursdayNight]);

      click(fixture, '[data-shift-id="p-thu"]');
      expect(element(fixture).querySelector('.sheet--over[role="dialog"]')).not.toBeNull();
      click(fixture, '.backdrop');
      expect(panel(fixture)).toBeNull();

      click(fixture, '[data-shift-id="p-thu"]');
      panel(fixture)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(panel(fixture)).toBeNull();
    });
  });

  it('says so when the week cannot be loaded', () => {
    const fixture = render('SUPERVISOR');
    flushWeek(fixture, '2026-W48', 'fail', { status: 500, statusText: 'Server Error' });

    expect(element(fixture).querySelector('[role="alert"]')?.textContent).toContain(
      "Could not load the week's schedule.",
    );
  });

  it('TC-SCRUM-67-02 shows the last loaded week, and when it was loaded, when it cannot be loaded again (offline, RNF06)', () => {
    // Kept from an earlier visit this morning; the API cannot be reached now.
    localStorage.setItem(
      LAST_PIQUETES_KEY,
      JSON.stringify({ week: '2026-W48', piquetes: [thursdayNight], savedAt: '2026-11-25T09:30:00Z' }),
    );
    const fixture = render('MEMBER');
    flushWeek(fixture, '2026-W48', 'fail', { status: 0, statusText: 'Unknown Error' });

    expect(element(fixture).querySelector('[role="alert"]')).toBeNull();
    expect(element(fixture).textContent).toContain(
      'You are offline. Showing the last loaded roster, last updated at 09:30.',
    );
    expect(columns(fixture)[3].querySelector('.shift-card')).not.toBeNull();
  });

  it('says on which day the roster shown offline was loaded, when not today', () => {
    localStorage.setItem(
      LAST_PIQUETES_KEY,
      JSON.stringify({ week: '2026-W48', piquetes: [thursdayNight], savedAt: '2026-11-24T18:05:00Z' }),
    );
    const fixture = render('SUPERVISOR');
    flushWeek(fixture, '2026-W48', 'fail', { status: 0, statusText: 'Unknown Error' });

    expect(element(fixture).textContent).toContain('last updated on Tuesday 24 November at 18:05.');
  });

  it('keeps when a week was loaded, for when it cannot be loaded again', () => {
    const fixture = render('MEMBER');
    flushWeek(fixture, '2026-W48', [thursdayNight]);

    expect(JSON.parse(localStorage.getItem(LAST_PIQUETES_KEY)!)).toEqual({
      week: '2026-W48',
      piquetes: [thursdayNight],
      savedAt: '2026-11-25T10:00:00.000Z',
    });
  });
});
