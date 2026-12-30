import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { AuthService } from '../auth/auth.service';
import { AppNotification, NotificationService } from '../notifications/notification.service';
import { http, serviceType, signInAs, testProviders } from '../testing/test-support';
import { ExtraHoursPage } from './extra-hours';
import { FINAL_REJECTION, duration, failureText, period, weekLine } from './extra-hours-text';
import { ExtraHours, ExtraHoursReview, WeekExtraHours } from './extra-hours.service';
import { MyServiceType } from './my-service-type';
import { RegisterExtraHoursData, RegisterExtraHoursDialog } from './register-dialog';

const MINE = '/api/v1/extra-hours';
const REVIEWS = '/api/v1/extra-hours/reviews';

function request(change: Partial<ExtraHours> = {}): ExtraHours {
  return {
    id: 'x-1',
    kind: 'CALL_OUT',
    status: 'WAITING',
    shiftStartsAt: null,
    startsAt: '2026-12-08T21:00:00Z',
    endsAt: '2026-12-08T23:30:00Z',
    reason: 'Synthetic reason',
    rejectionReason: null,
    contestComment: null,
    finalRejectionReason: null,
    decidedAt: null,
    ...change,
  };
}

const week: WeekExtraHours = {
  week: '2026-W50',
  approvedMinutes: 180,
  requestMinutes: 150,
  limitHours: 10,
  overLimit: false,
};

function review(change: Partial<ExtraHoursReview> = {}): ExtraHoursReview {
  return { memberName: 'Synthetic Member', version: 0, request: request(), weeks: [week], ...change };
}

function element(fixture: ComponentFixture<unknown>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function button(fixture: ComponentFixture<unknown>, name: string): HTMLButtonElement | undefined {
  return Array.from(element(fixture).querySelectorAll('button')).find((each) => each.textContent!.trim() === name);
}

function press(fixture: ComponentFixture<unknown>, name: string): void {
  button(fixture, name)!.click();
  fixture.detectChanges();
}

function type(fixture: ComponentFixture<unknown>, selector: string, value: string): void {
  const field = element(fixture).querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  field.value = value;
  field.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

/** Extra hours: what a professional registers and follows, and what a supervisor decides (SCRUM-84). */
describe('Extra hours', () => {
  afterEach(() => {
    http().verify();
    localStorage.clear();
    vi.useRealTimers();
  });

  describe('the words', () => {
    beforeEach(() => TestBed.configureTestingModule({ providers: testProviders }));

    it('gives times on the Lisbon clock, with the day of the end when it is another', () => {
      expect(period('2026-12-08T20:00:00Z', '2026-12-08T22:30:00Z')).toBe('Tue 8 Dec, 20:00 – 22:30');
      expect(period('2026-12-08T20:00:00Z', '2026-12-09T02:00:00Z')).toBe('Tue 8 Dec, 20:00 – Wed 9 Dec, 02:00');
      expect(period('2026-07-08T22:30:00Z', '2026-07-08T23:30:00Z')).toBe('Wed 8 Jul, 23:30 – Thu 9 Jul, 00:30');
    });

    it('gives a length in hours and minutes', () => {
      // Its spaces do not break, so "6 h 30 min" is never on two lines (TC-SCRUM-182-21)
      expect([0, 45, 60, 150].map(duration)).toEqual(['0\u00a0h', '45\u00a0min', '1\u00a0h', '2\u00a0h\u00a030\u00a0min']);
    });

    it("TC-SCRUM-84-02 adds the request to the week's approved hours, next to the limit", () => {
      expect(weekLine(week)).toBe(
        '7 – 13 December 2026: 3\u00a0h approved + 2\u00a0h\u00a030\u00a0min now = 5\u00a0h\u00a030\u00a0min. The limit is 10\u00a0h.',
      );
    });
  });

  describe('who is a professional', () => {
    beforeEach(() => {
      signInAs('MEMBER');
      TestBed.configureTestingModule({ providers: [...testProviders, MyServiceType] });
    });

    function own() {
      const type = TestBed.inject(MyServiceType);
      TestBed.tick();
      return { type, read: http().expectOne('/api/v1/members/00000000-0000-4000-8000-000000000001') };
    }

    it('TC-SCRUM-84-06 is read from their own record, and is not known until then and after sign-out', () => {
      const { type, read } = own();
      expect(type.professional()).toBeNull();
      read.flush({ serviceType: 'PROFESSIONAL' });
      expect(type.professional()).toBe(true);
      TestBed.inject(AuthService).signOut();
      TestBed.tick();
      expect(type.professional()).toBeNull();
    });

    it('TC-SCRUM-84-06 is no for a volunteer, and still not known when it cannot be read', () => {
      const { type, read } = own();
      read.flush({ serviceType: 'VOLUNTEER' });
      expect(type.professional()).toBe(false);
      TestBed.inject(AuthService).session.update((session) => ({ ...session!, memberId: 'other' }));
      TestBed.tick();
      http().expectOne('/api/v1/members/other').error(new ProgressEvent('error'));
      expect(type.professional()).toBeNull();
    });
  });

  describe('registering', () => {
    const close = vi.fn();

    function open(data: RegisterExtraHoursData = null) {
      vi.useFakeTimers({ now: new Date('2026-12-09T10:00:00Z'), toFake: ['Date'] });
      close.mockClear();
      TestBed.configureTestingModule({
        imports: [RegisterExtraHoursDialog],
        providers: [
          ...testProviders,
          { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
          { provide: MAT_DIALOG_DATA, useValue: data },
          { provide: MatDialogRef, useValue: { close } },
        ],
      });
      const fixture = TestBed.createComponent(RegisterExtraHoursDialog);
      fixture.detectChanges();
      return fixture;
    }

    function fillIn(fixture: ComponentFixture<unknown>) {
      type(fixture, '[name="startsAtDay"]', '2026-12-08');
      type(fixture, '[name="startsAtTime"]', '21:00');
      type(fixture, '[name="endsAtDay"]', '2026-12-08');
      type(fixture, '[name="endsAtTime"]', '23:30');
      type(fixture, '[name="reason"]', '  Synthetic reason ');
    }

    it('TC-SCRUM-84-01 sends a call-out in UTC, and closes with what was saved', () => {
      const fixture = open();
      fillIn(fixture);
      press(fixture, 'Register');
      press(fixture, 'Register'); // A second click before the answer sends nothing
      const sent = http().expectOne({ method: 'POST', url: MINE });
      expect(sent.request.body).toEqual({
        kind: 'CALL_OUT',
        startsAt: '2026-12-08T21:00:00Z',
        endsAt: '2026-12-08T23:30:00Z',
        reason: 'Synthetic reason',
      });
      sent.flush(request());
      expect(close).toHaveBeenCalledWith(request());
    });

    it('TC-SCRUM-84-01 an extension shows the shift, starts the end on its last day, and never sends a start', () => {
      const fixture = open({ slotId: 's-1', startsAt: '2026-12-07T20:00:00Z', endsAt: '2026-12-08T08:00:00Z' });
      expect(element(fixture).textContent).toContain('Mon 7 Dec, 20:00 – Tue 8 Dec, 08:00');
      expect(element(fixture).querySelector('[name="startsAtDay"]')).toBeNull();
      expect(element(fixture).querySelector<HTMLInputElement>('[name="endsAtDay"]')!.value).toBe('2026-12-08');
      type(fixture, '[name="endsAtTime"]', '09:15');
      type(fixture, '[name="reason"]', 'Fire');
      press(fixture, 'Register');
      const sent = http().expectOne({ method: 'POST', url: MINE });
      expect(sent.request.body).toEqual({
        kind: 'EXTENSION',
        slotId: 's-1',
        endsAt: '2026-12-08T09:15:00Z',
        reason: 'Fire',
      });
      sent.flush({ errors: [{ field: 'slotId', code: 'unknown_shift' }] }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe('This shift is no longer yours.');
    });

    it('TC-SCRUM-84-07 still going on: no end is asked for or sent', () => {
      const fixture = open();
      fillIn(fixture);
      element(fixture).querySelector<HTMLInputElement>('[name="ongoing"]')!.click();
      fixture.detectChanges();
      expect(element(fixture).querySelector('[name="endsAtDay"]')).toBeNull();
      press(fixture, 'Register');
      const sent = http().expectOne({ method: 'POST', url: MINE });
      expect(sent.request.body.endsAt).toBeNull();
      sent.flush(request({ status: 'IN_PROGRESS', endsAt: null }));
    });

    it('RNF10 what is missing is told next to its field, which gets the focus, and nothing is sent', async () => {
      const fixture = open();
      document.body.append(element(fixture));
      press(fixture, 'Register');
      await fixture.whenStable();
      const alerts = Array.from(element(fixture).querySelectorAll('[role="alert"]'), (each) => each.textContent);
      expect(alerts).toEqual([
        'Fill in the day and time it started.',
        'Fill in the day and time it ended.',
        'Write a reason.',
      ]);
      expect(document.activeElement).toBe(element(fixture).querySelector('[name="startsAtDay"]'));
      const reason = element(fixture).querySelector('[name="reason"]')!;
      expect(reason.getAttribute('aria-describedby')).toBe('reason-error');
      expect(element(fixture).querySelector('label[for="reason"]')!.textContent).toBe('Reason');
    });

    it.each([
      ['endsAt', 'ends_before_start', 'The end must be after the start.'],
      ['startsAt', 'in_the_future', 'The start is in the future.'],
      ['endsAt', 'over_24_hours', 'It can last 24 hours at most.'],
      ['endsAt', 'overlaps_shift', 'You had a shift at that time.'],
      ['endsAt', 'overlaps_request', 'You already registered this time.'],
      ['startsAt', 'too_old', 'It started more than 30 days ago, so it can no longer be registered.'],
    ])('TC-SCRUM-84-05, TC-SCRUM-84-08 a refusal of %s (%s) is told in words', (field, code, words) => {
      const fixture = open();
      fillIn(fixture);
      press(fixture, 'Register');
      http()
        .expectOne({ method: 'POST', url: MINE })
        .flush({ errors: [{ field, code }] }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(element(fixture).querySelector(`#${field}-error`)!.textContent).toBe(words);
      expect(close).not.toHaveBeenCalled();
      expect(button(fixture, 'Register')!.disabled).toBe(false);
    });

    it('says when it could not be saved, and it can be tried again', () => {
      const fixture = open();
      fillIn(fixture);
      press(fixture, 'Register');
      http().expectOne({ method: 'POST', url: MINE }).error(new ProgressEvent('error'));
      fixture.detectChanges();
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe('Could not save. Try again.');
    });
  });

  function openPage(role: string, professional: boolean) {
    signInAs(role);
    TestBed.configureTestingModule({
      imports: [ExtraHoursPage],
      providers: [...testProviders, serviceType(professional)],
    });
    const fixture = TestBed.createComponent(ExtraHoursPage);
    fixture.detectChanges();
    return fixture;
  }

  describe('the professional', () => {
    function mine(...requests: ExtraHours[]) {
      const fixture = openPage('MEMBER', true);
      http().expectOne(MINE).flush(requests);
      fixture.detectChanges();
      return fixture;
    }

    it('TC-SCRUM-84-01 sees each request with its state, and no part for supervisors', () => {
      const fixture = mine(
        request(),
        request({ id: 'x-2', kind: 'EXTENSION', status: 'APPROVED', shiftStartsAt: '2026-12-08T09:00:00Z' }),
      );
      const text = element(fixture).textContent!;
      expect(text).toContain('Off-hours call-out');
      expect(text).toContain('Waiting for approval');
      expect(text).toContain('Tue 8 Dec, 21:00 – 23:30 (2\u00a0h\u00a030\u00a0min)');
      expect(text).toContain('After the shift Tue 8 Dec, 09:00 – 21:00');
      expect(text).not.toContain('To decide');
      expect(button(fixture, 'Register call-out')).toBeDefined();
    });

    it('TC-SCRUM-84-07 adds the end to one in progress, which then waits for approval', () => {
      const fixture = mine(request({ status: 'IN_PROGRESS', endsAt: null }));
      expect(element(fixture).textContent).toContain('Since Tue 8 Dec, 21:00');
      press(fixture, 'Add end');
      press(fixture, 'Add end');
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe('Fill in the day and time it ended.');
      type(fixture, '[type="date"]', '2026-12-08');
      type(fixture, '[type="time"]', '23:30');
      press(fixture, 'Add end');
      const sent = http().expectOne({ method: 'POST', url: `${MINE}/x-1/end` });
      expect(sent.request.body).toEqual({ endsAt: '2026-12-08T23:30:00Z' });
      sent.flush(request());
      fixture.detectChanges();
      expect(element(fixture).querySelector('output')!.textContent).toBe('Sent: waiting for approval.');
      expect(button(fixture, 'Add end')).toBeUndefined();
    });

    it('TC-SCRUM-84-03 sees why it was rejected and contests it with a comment', () => {
      const rejected = request({ status: 'REJECTED', rejectionReason: 'Not on the call list' });
      const fixture = mine(rejected);
      expect(element(fixture).textContent).toContain('Rejected: Not on the call list');
      press(fixture, 'Contest');
      press(fixture, 'Contest');
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe('Write a comment.');
      type(fixture, 'textarea', 'I was called');
      press(fixture, 'Contest');
      const sent = http().expectOne({ method: 'POST', url: `${MINE}/x-1/contest` });
      expect(sent.request.body).toEqual({ comment: 'I was called' });
      sent.flush({ ...rejected, status: 'CONTESTED', contestComment: 'I was called' });
      fixture.detectChanges();
      expect(element(fixture).textContent).toContain('Contested, waiting for approval');
      expect(button(fixture, 'Contest')).toBeUndefined();
    });

    it('RNF10 the focus follows: into the form when it opens, and back to its button on Cancel', async () => {
      const fixture = mine(request({ status: 'REJECTED', rejectionReason: 'No' }));
      document.body.append(element(fixture));
      press(fixture, 'Contest');
      await fixture.whenStable();
      expect(document.activeElement).toBe(element(fixture).querySelector('textarea'));
      press(fixture, 'Cancel');
      await fixture.whenStable();
      expect(document.activeElement).toBe(button(fixture, 'Contest'));
    });

    it('TC-SCRUM-84-08 says why it can no longer be contested', () => {
      const fixture = mine(request({ status: 'REJECTED', rejectionReason: 'No' }));
      press(fixture, 'Contest');
      type(fixture, 'textarea', 'I was called');
      press(fixture, 'Contest');
      http()
        .expectOne({ method: 'POST', url: `${MINE}/x-1/contest` })
        .flush({ code: 'time_taken' }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe(
        "You registered this time again, so this one can't be contested.",
      );
    });

    it('TC-SCRUM-84-04 rejected again: no "Contest", and the member is told it is final', () => {
      const fixture = mine(
        request({
          status: 'REJECTED_AGAIN',
          rejectionReason: 'No',
          contestComment: 'Yes',
          finalRejectionReason: 'Still no',
        }),
      );
      expect(button(fixture, 'Contest')).toBeUndefined();
      expect(element(fixture).querySelector('.final')!.textContent).toBe(FINAL_REJECTION);
      expect(FINAL_REJECTION).toBe(
        'Rejected again. This is final in Escala. To contest it again, speak to your commander in person.',
      );
      expect(element(fixture).textContent).toContain('Rejected again: Still no');
    });

    it('loads again when a notification about extra hours arrives', () => {
      const fixture = mine(request());
      const list = TestBed.inject(NotificationService).list as unknown as { set(value: AppNotification[]): void };
      list.set([
        {
          id: 'n-1',
          type: 'EXTRA_HOURS_APPROVED',
          week: '2026-W50',
          createdAt: '2026-12-09T10:00:00Z',
          read: false,
          extraHoursId: 'x-1',
        },
      ]);
      fixture.detectChanges();
      http().expectOne(MINE).flush([request({ status: 'APPROVED' })]);
      fixture.detectChanges();
      expect(element(fixture).textContent).toContain('Approved');
    });

    it('TC-SCRUM-84-06 a volunteer who opens the address is told it is for professionals', () => {
      const fixture = openPage('MEMBER', false);
      expect(element(fixture).textContent).toContain('Only professionals register extra hours.');
      expect(button(fixture, 'Register call-out')).toBeUndefined();
    });
  });

  describe('the supervisor', () => {
    function deciding(...toDecide: ExtraHoursReview[]) {
      const fixture = openPage('SUPERVISOR', false);
      http().expectOne(REVIEWS).flush({ toDecide, decided: [] });
      fixture.detectChanges();
      return fixture;
    }

    it("TC-SCRUM-84-02 sees who, when, why and the week's hours, and approves", () => {
      const fixture = deciding(review());
      const text = element(fixture).textContent!;
      expect(text).toContain('Synthetic Member');
      expect(text).toContain('Reason: Synthetic reason');
      expect(text).toContain('3\u00a0h approved + 2\u00a0h\u00a030\u00a0min now = 5\u00a0h\u00a030\u00a0min. The limit is 10\u00a0h.');
      expect(element(fixture).querySelector('.over-limit')).toBeNull();
      expect(text).not.toContain('My extra hours');

      press(fixture, 'Approve');
      const sent = http().expectOne({ method: 'POST', url: `${MINE}/x-1/approve` });
      expect(sent.request.body).toEqual({ version: 0 });
      sent.flush(review());
      http()
        .expectOne(REVIEWS)
        .flush({ toDecide: [], decided: [review({ request: request({ status: 'APPROVED' }) })] });
      fixture.detectChanges();
      expect(element(fixture).querySelector('output')!.textContent).toBe('Approved: Synthetic Member.');
      expect(element(fixture).querySelector('.to-decide')!.textContent).toContain('Nothing waiting for you.');
      expect(element(fixture).querySelector('.decided')!.textContent).toContain('Approved');
    });

    it('TC-SCRUM-84-02 is warned above the limit, and can still approve', () => {
      const fixture = deciding(review({ weeks: [{ ...week, overLimit: true }] }));
      expect(element(fixture).querySelector('.over-limit')!.textContent).toContain('above the weekly limit');
      expect(button(fixture, 'Approve')!.disabled).toBe(false);
    });

    it('TC-SCRUM-84-03 rejects only with a reason', () => {
      const fixture = deciding(review());
      press(fixture, 'Reject');
      expect(element(fixture).textContent).not.toContain('it will be final');
      press(fixture, 'Reject');
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe('Write a reason.');
      type(fixture, 'textarea', ' Not on the call list ');
      press(fixture, 'Reject');
      const sent = http().expectOne({ method: 'POST', url: `${MINE}/x-1/reject` });
      expect(sent.request.body).toEqual({ version: 0, reason: 'Not on the call list' });
      sent.flush(review());
      http().expectOne(REVIEWS).flush({ toDecide: [], decided: [] });
    });

    it('TC-SCRUM-84-04 sees the first rejection and the comment of a contested one, and that rejecting it is final', async () => {
      const contested = request({ status: 'CONTESTED', rejectionReason: 'No', contestComment: 'I was called' });
      const fixture = deciding(review({ version: 2, request: contested }));
      expect(element(fixture).textContent).toContain('Rejected: No');
      expect(element(fixture).textContent).toContain('Contested: I was called');
      document.body.append(element(fixture));
      press(fixture, 'Reject');
      expect(element(fixture).textContent).toContain('it will be final');
      await fixture.whenStable();
      expect(document.activeElement).toBe(element(fixture).querySelector('textarea'));
    });

    it('TC-SCRUM-84-02 when someone else decided first, says so and loads the list again', () => {
      const fixture = deciding(review());
      press(fixture, 'Approve');
      http()
        .expectOne({ method: 'POST', url: `${MINE}/x-1/approve` })
        .flush({ code: 'not_waiting' }, { status: 409, statusText: 'Conflict' });
      http().expectOne(REVIEWS).flush({ toDecide: [], decided: [] });
      fixture.detectChanges();
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toContain('Someone already decided it');
    });

    it('TC-SCRUM-84-09 a professional supervisor has both parts', () => {
      const fixture = openPage('SUPERVISOR', true);
      http().expectOne(REVIEWS).flush({ toDecide: [], decided: [] });
      http().expectOne(MINE).flush([request()]);
      fixture.detectChanges();
      const titles = Array.from(element(fixture).querySelectorAll('h2'), (each) => each.textContent);
      expect(titles).toEqual(['To decide', 'My extra hours']);
    });
  });

  it('TC-SCRUM-182-03 each list says "Loading…" until it is here, and not with its error', () => {
    const fixture = openPage('SUPERVISOR', true);
    const lists = () => Array.from(element(fixture).querySelectorAll('ul')).map((list) => list.textContent!.trim());
    expect(lists()).toEqual(['Loading…', 'Loading…']);

    http().expectOne(MINE).flush([]);
    http().expectOne(REVIEWS).flush('fail', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(lists().sort()).toEqual(['', 'Nothing registered yet.']);
    expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe(
      'Could not load the extra hours to decide. Escala is not answering. Try again in a moment.',
    );
  });

  describe('TC-SCRUM-182-09 until their own record is here, nobody is told that they are not a professional', () => {
    const OWN = '/api/v1/members/00000000-0000-4000-8000-000000000001';

    // With the real MyServiceType: the other tests of the page say who is a professional
    function opening(role: string) {
      signInAs(role);
      TestBed.configureTestingModule({ imports: [ExtraHoursPage], providers: [...testProviders, MyServiceType] });
      const fixture = TestBed.createComponent(ExtraHoursPage);
      document.body.append(element(fixture));
      fixture.detectChanges();
      return fixture;
    }
    const says = (fixture: ComponentFixture<unknown>) =>
      Array.from(element(fixture).querySelectorAll('h1, h2, p, output, li'), (each) => each.textContent!.trim()).join(' | ');

    afterEach(() => document.querySelectorAll('body > div').forEach((each) => each.remove()));

    it('"Loading…", then an error that can be tried again, and then their extra hours', () => {
      const fixture = opening('MEMBER');
      expect(says(fixture)).toBe('Extra hours | Loading…');

      http().expectOne(OWN).flush('fail', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe(
        'Could not check if you register extra hours. Escala is not answering. Try again in a moment.',
      );
      expect(says(fixture)).not.toContain('Only professionals');

      press(fixture, 'Try again');
      expect(says(fixture)).toBe('Extra hours | Loading…');
      expect(document.activeElement).toBe(element(fixture).querySelector('h1'));
      http().expectOne(OWN).flush({ serviceType: 'PROFESSIONAL' });
      fixture.detectChanges();
      http().expectOne(MINE).flush([]);
      fixture.detectChanges();
      expect(says(fixture)).toContain('Nothing registered yet.');
    });

    it('a volunteer is told only once it is known', () => {
      const fixture = opening('MEMBER');
      http().expectOne(OWN).flush({ serviceType: 'VOLUNTEER' });
      fixture.detectChanges();
      expect(says(fixture)).toBe('Extra hours | Only professionals register extra hours.');
    });

    it('a supervisor decides the others while theirs is not known, and is told when it does not come', () => {
      const fixture = opening('SUPERVISOR');
      http().expectOne(REVIEWS).flush({ toDecide: [], decided: [] });
      http().expectOne((req) => req.url.startsWith('/api/v1/members/')).error(new ProgressEvent('error'));
      fixture.detectChanges();
      expect(says(fixture)).toContain('Nothing waiting for you.');
      expect(element(fixture).querySelector('[role="alert"]')!.textContent).toBe(
        'Could not check if you register extra hours. There is no network. Check it, then try again.',
      );
    });
  });

  it('TC-SCRUM-182-17 "Try again" loads each list again, and the error goes when it comes', () => {
    const fixture = openPage('SUPERVISOR', true);
    const alerts = () => Array.from(element(fixture).querySelectorAll('[role="alert"]'), (each) => each.textContent);
    http().expectOne(MINE).error(new ProgressEvent('error'));
    http().expectOne(REVIEWS).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(alerts()).toEqual([
      'Could not load the extra hours to decide. There is no network. Check it, then try again.',
      'Could not load your extra hours. There is no network. Check it, then try again.',
    ]);

    for (const [url, empty] of [[REVIEWS, { toDecide: [], decided: [] }], [MINE, []]] as const) {
      press(fixture, 'Try again');
      http().expectOne(url).flush(empty as never);
      fixture.detectChanges();
    }
    expect(alerts()).toEqual([]);
    expect(element(fixture).textContent).toContain('Nothing waiting for you.');
    expect(element(fixture).textContent).toContain('Nothing registered yet.');
  });

  it('an answer that is not from the API is a failure to try again', () => {
    TestBed.configureTestingModule({ providers: testProviders });
    expect(failureText({ error: null } as never)).toBe('Could not save. Try again.');
  });
});
