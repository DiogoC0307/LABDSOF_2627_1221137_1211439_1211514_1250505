import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { http, signInAs, testProviders } from '../testing/test-support';
import { SwapDialog, SwapDialogData, swapRefusal } from './swap-dialog';

const ME = '00000000-0000-4000-8000-000000000001';
const NOW = new Date('2026-11-25T10:00:00Z');

/** The swap dialog (SCRUM-68, SCRUM-69): who can be asked, a refusal, a decline, and an accept. */
describe('SwapDialog', () => {
  let configured = false;

  // Before every shift here; only the date, so what waits still waits
  const beforeTheShifts = () => vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  beforeEach(beforeTheShifts);

  afterEach(() => {
    vi.useRealTimers();
    if (configured) {
      http()
        .match((req) => req.method === 'GET' || req.method === 'POST')
        .filter((request) => !request.cancelled)
        .forEach((request) => request.flush([]));
      http().verify();
      TestBed.resetTestingModule();
      configured = false;
    }
    localStorage.clear();
  });

  it('turns a refusal code into the sentence the member reads', () => {
    expect(swapRefusal(error({ message: 'Use "I can\'t come" instead.' }))).toBe('Use "I can\'t come" instead.');
    expect(swapRefusal(error({ refusalDetail: { code: 'too_soon', minutes: 120 } }))).toContain("I can't come");
    expect(swapRefusal(error({ refusalDetail: { code: 'wrong_function' } }))).toContain('function');
    expect(swapRefusal(error({ refusalDetail: { code: 'already_asked' } }))).toContain('already asked');
    expect(swapRefusal(error({ refusalDetail: { code: 'not_a_colleague' } }))).toContain('colleague');
    expect(swapRefusal(error({ refusalDetail: { code: 'no_driver', weekday: 'SATURDAY' } }))).toContain('no driver');
    expect(swapRefusal(error({}))).toBe('Could not ask for this swap.');
  });

  it('lists a colleague and asks them', async () => {
    const fixture = await open(ask('slot-mine'));
    offered([option()]);
    fixture.detectChanges();
    expect(text(fixture)).toContain('Ask Synthetic Colleague');

    fixture.nativeElement.querySelector('button.ask-colleague').click();
    const asked = http().expectOne({ method: 'POST', url: '/api/v1/swaps' });
    expect(asked.request.body).toEqual({ requesterSlotId: 'slot-mine', colleagueSlotId: 'slot-theirs' });
    asked.flush({ id: 'swap-1', status: 'PENDING' });
    fixture.detectChanges();
    expect(text(fixture)).toContain("They'll see both shifts");
  });

  it('TC-SCRUM-182-30 says which shift the member gives, who was asked, and that they keep it until the swap is done', async () => {
    const fixture = await open(ask('slot-mine'));
    offered([option()]);
    fixture.detectChanges();
    expect(words(fixture)).toContain(
      'You give: Crew member, Saturday 28 November, 08:00 – 20:00. Choose the shift you want instead. ' +
        'The rules are checked when they accept.',
    );

    fixture.nativeElement.querySelector('button.ask-colleague').click();
    http().expectOne({ method: 'POST', url: '/api/v1/swaps' }).flush({ id: 'swap-1', status: 'PENDING' });
    fixture.detectChanges();
    expect(words(fixture)).toContain(
      "Asked Synthetic Colleague. They'll see both shifts in their notifications. You keep your shift until the swap is done.",
    );
  });

  it('TC-SCRUM-182-30 "Ask someone else" says again which shift the member gives', async () => {
    const fixture = await open({ kind: 'request', requestId: 'swap-1' });
    http().expectOne('/api/v1/swaps/swap-1').flush(swap('DECLINED'));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button.ask-someone-else').click();
    offered([option()]);
    fixture.detectChanges();
    expect(words(fixture)).toContain('You give: Driver, Sat 5 Dec, 20:00 – 08:00 (next day). Choose the shift you want instead.');
  });

  it('says when nobody qualifies, and shows the 2 h sentence', async () => {
    const empty = await open(ask('slot-mine'));
    offered([]);
    empty.detectChanges();
    expect(text(empty)).toContain('Nobody with the right function');

    const soon = await open(ask('slot-soon'));
    http()
      .expectOne((req) => req.url === '/api/v1/swaps/options')
      .flush({ refusalDetail: { code: 'too_soon', minutes: 120 } }, { status: 409, statusText: 'Conflict' });
    soon.detectChanges();
    expect(text(soon)).toContain("I can't come");
  });

  it('shows Declined to the member who asked, who can then ask someone else', async () => {
    const fixture = await open({ kind: 'request', requestId: 'swap-1' });
    http().expectOne('/api/v1/swaps/swap-1').flush(swap('DECLINED'));
    fixture.detectChanges();
    expect(text(fixture)).toContain('Declined');

    fixture.nativeElement.querySelector('button.ask-someone-else').click();
    offered([]);
    fixture.detectChanges();
    expect(text(fixture)).toContain('Nobody with the right function');
  });

  describe('a swap that the rules refused (SCRUM-219)', () => {
    const REFUSED = { ...swap('PENDING'), refusal: "Your colleague can't take this shift." };
    const askElse = (fixture: ComponentFixture<SwapDialog>) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.ask-someone-else');

    async function opened(request: object) {
      const fixture = await open({ kind: 'request', requestId: 'swap-1' });
      http().expectOne('/api/v1/swaps/swap-1').flush(request);
      fixture.detectChanges();
      return fixture;
    }

    async function askingElse(request: object, options: object[]) {
      const fixture = await opened(request);
      askElse(fixture)!.click();
      const read = http().expectOne((req) => req.url === '/api/v1/swaps/options');
      expect(read.request.params.get('slotId')).toBe('slot-mine');
      read.flush(options);
      mySwaps().flush([request]);
      fixture.detectChanges();
      return fixture;
    }

    it('TC-SCRUM-219-08 lets the member who asked ask someone else, for the same shift of theirs', async () => {
      const other = { ...option(), slotId: 'slot-other', memberId: 'm-3', memberName: 'Another Colleague' };
      const fixture = await askingElse(REFUSED, [other]);
      expect(words(fixture)).toContain('You give: Driver, Sat 5 Dec, 20:00 – 08:00 (next day).');
      fixture.nativeElement.querySelector('button.ask-colleague').click();
      const asked = http().expectOne({ method: 'POST', url: '/api/v1/swaps' });
      expect(asked.request.body).toEqual({ requesterSlotId: 'slot-mine', colleagueSlotId: 'slot-other' });
      asked.flush({ id: 'swap-2', status: 'PENDING' });
      fixture.detectChanges();
      expect(words(fixture)).toContain('Asked Another Colleague.');
    });

    it.each([
      ['the colleague', { ...REFUSED, requesterId: 'm-2', colleagueId: ME }],
      ['who asked, while the colleague has not answered', swap('PENDING')],
      ['who asked, when the check failed', { ...swap('PENDING'), checkFailed: true }],
      ['who asked, once the swap is done', swap('ACCEPTED')],
    ])('TC-SCRUM-219-08 does not offer it to %s', async (_, request) => {
      expect(askElse(await opened(request))).toBeNull();
    });

    it('TC-SCRUM-219-09 leaves out the shift that was refused, which the API does not let them ask for again', async () => {
      const sameColleague = { ...option(), slotId: 'slot-theirs-2', startsAt: '2026-12-03T08:00:00Z', endsAt: '2026-12-03T20:00:00Z' };
      const shown = (fixture: ComponentFixture<SwapDialog>) =>
        [...(fixture.nativeElement as HTMLElement).querySelectorAll('button.ask-colleague')].map((each) => each.textContent!.replace(/\s+/g, ' ').trim());
      const refused = await askingElse(REFUSED, [option(), sameColleague]);
      expect(shown(refused)).toHaveLength(1);
      expect(shown(refused)[0]).toContain('Thu 3 Dec');

      const nobody = await askingElse(REFUSED, [option()]);
      expect(words(nobody)).toContain('Nobody else with the right function has a shift you can swap.');

      // A colleague who declined can be asked again
      expect(shown(await askingElse(swap('DECLINED'), [option(), sameColleague]))).toHaveLength(2);
    });

    const alert = (fixture: ComponentFixture<SwapDialog>) =>
      (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent;
    const options = () => http().expectOne((req) => req.url === '/api/v1/swaps/options');

    it.each([
      ['the rules refused', REFUSED],
      ['the colleague declined', swap('DECLINED')],
    ])('TC-SCRUM-219-11 an old notification of a swap that %s says that the shift is not theirs any more', async (_, request) => {
      const fixture = await opened(request);
      askElse(fixture)!.click();
      options().flush(null, { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();
      expect(alert(fixture)).toBe('You are no longer on this shift.');
      expect(fixture.nativeElement.querySelector('app-load-error')).toBeNull(); // Trying again does not help
      expect(text(fixture)).not.toContain('Nobody');
    });

    it('TC-SCRUM-219-11 says the same to who asks from a shift that was theirs when the page loaded', async () => {
      const fixture = await open(ask('slot-mine'));
      options().flush(null, { status: 404, statusText: 'Not Found' });
      fixture.detectChanges();
      expect(alert(fixture)).toBe('You are no longer on this shift.');
    });

    it.each([
      ['there is no network', 0, 'There is no network. Check it, then try again.'],
      ['Escala does not answer', 503, 'Escala is not answering. Try again in a moment.'],
    ])('TC-SCRUM-219-12 still offers "Try again" when %s', async (_, status, why) => {
      const fixture = await opened(REFUSED);
      askElse(fixture)!.click();
      options().error(new ProgressEvent('error'), { status, statusText: 'Failed' });
      fixture.detectChanges();
      expect(alert(fixture)).toBe(`Could not load your colleagues' shifts. ${why}`);
      expect(fixture.nativeElement.querySelector('app-load-error button').textContent).toContain('Try again');
    });

    describe('TC-SCRUM-219-13 who was refused by two colleagues', () => {
      const from = (slotId: string, memberName: string) => ({ ...option(), slotId, memberName });
      const OFFERED = [
        from('slot-theirs', 'First Refused'),
        from('slot-second', 'Second Refused'),
        from('slot-waiting', 'Not Answered'),
        from('slot-declined', 'Declined Before'),
        from('slot-elsewhere', 'Refused Elsewhere'),
      ];
      const MINE = [
        REFUSED,
        { ...REFUSED, id: 'swap-2', colleagueSlotId: 'slot-second' },
        { ...swap('PENDING'), id: 'swap-3', colleagueSlotId: 'slot-waiting' },
        { ...swap('DECLINED'), id: 'swap-4', colleagueSlotId: 'slot-declined' },
        { ...REFUSED, id: 'swap-5', requesterSlotId: 'slot-mine-2', colleagueSlotId: 'slot-elsewhere' },
      ];
      const names = (fixture: ComponentFixture<SwapDialog>) =>
        [...(fixture.nativeElement as HTMLElement).querySelectorAll('.ask-name')].map((each) => each.textContent!.trim());

      it('is offered neither of the two shifts, from the notification', async () => {
        const fixture = await opened(REFUSED);
        askElse(fixture)!.click();
        options().flush(OFFERED);
        mySwaps().flush(MINE);
        fixture.detectChanges();
        expect(names(fixture)).toEqual(['Ask Not Answered', 'Ask Declined Before', 'Ask Refused Elsewhere']);
      });

      it('is offered neither of the two shifts, from their own shift', async () => {
        const fixture = await open(ask('slot-mine'));
        options().flush(OFFERED.slice(0, 2));
        mySwaps().flush(MINE);
        fixture.detectChanges();
        expect(names(fixture)).toEqual([]);
        expect(words(fixture)).toContain('Nobody else with the right function has a shift you can swap.');
      });

      it('still gets the list when their swaps do not load, without the shift of the swap they opened', async () => {
        const fixture = await opened(REFUSED);
        askElse(fixture)!.click();
        options().flush(OFFERED.slice(0, 2));
        mySwaps().flush(null, { status: 503, statusText: 'Service Unavailable' });
        fixture.detectChanges();
        expect(names(fixture)).toEqual(['Ask Second Refused']);
      });
    });
  });

  describe('when a published week changed one of the two shifts (SCRUM-206)', () => {
    const ended = { ...swap('DECLINED'), status: 'REJECTED', shiftChanged: true, rejectionReason: 'One of the two shifts changed.' };
    const SAID = "This swap can't be done. One of the two shifts changed.";
    const place = (id: string, memberId: string | null) => ({ id, role: 'DRIVER', status: 'FILLED', memberId });
    /** The shift that the member gave, as it is now: a day later than when they asked. */
    const now = (slots: object[], change: object = {}) => [
      { id: 'other', dutyDate: '2026-12-01', startsAt: '2026-12-01T08:00:00Z', endsAt: '2026-12-01T20:00:00Z', slots: [place('slot-theirs', 'm-2')] },
      { id: 'mine', dutyDate: '2026-12-06', startsAt: '2026-12-06T20:00:00Z', endsAt: '2026-12-07T08:00:00Z', slots, ...change },
    ];

    async function opened(request: object = ended) {
      const fixture = await open({ kind: 'request', requestId: 'swap-1' });
      http().expectOne('/api/v1/swaps/swap-1').flush(request);
      fixture.detectChanges();
      return fixture;
    }

    const week = () => http().expectOne((req) => req.url === '/api/v1/piquetes' && req.params.get('week') === '2026-W49');
    const someoneElse = (fixture: ComponentFixture<SwapDialog>) =>
      fixture.nativeElement.querySelector('button.ask-someone-else') as HTMLButtonElement | null;

    it('TC-SCRUM-206-12 says so to both members, and never that it was rejected; a rejection keeps its reason', async () => {
      const asker = await opened();
      expect(words(asker)).toContain(SAID);
      expect(text(asker)).not.toContain('Rejected');
      week().flush([]);

      const colleague = await opened({ ...ended, requesterId: 'other', colleagueId: ME });
      expect(words(colleague)).toContain(SAID);
      http().expectNone((req) => req.url === '/api/v1/piquetes');
      expect(someoneElse(colleague)).toBeNull();

      const rejected = await opened({ ...ended, shiftChanged: undefined, rejectionReason: 'Both are needed.' });
      expect(words(rejected)).toContain('Rejected: Both are needed.');
      http().expectNone((req) => req.url === '/api/v1/piquetes');
      expect(someoneElse(rejected)).toBeNull();
    });

    it.each([
      ['in the same place', [place('slot-mine', ME)], 'slot-mine'],
      ['in another place of that shift', [place('slot-mine', 'm-3'), place('slot-next', ME)], 'slot-next'],
    ])('TC-SCRUM-206-13 who asked, still on the shift %s, asks someone else, for the shift as it is now', async (_, slots, slotId) => {
      const fixture = await opened();
      expect(someoneElse(fixture)).toBeNull(); // Not before it is known
      week().flush(now(slots));
      fixture.detectChanges();
      someoneElse(fixture)!.click();
      fixture.detectChanges();

      http().expectOne((req) => req.url === '/api/v1/swaps/options' && req.params.get('slotId') === slotId).flush([option()]);
      mySwaps().flush([]);
      fixture.detectChanges();
      expect(words(fixture)).toContain('You give: Driver, Sun 6 Dec, 20:00 – 08:00 (next day).');
      expect(someoneElse(fixture)).toBeNull();
      fixture.nativeElement.querySelector('button.ask-colleague').click();
      const asked = http().expectOne({ method: 'POST', url: '/api/v1/swaps' });
      expect(asked.request.body).toEqual({ requesterSlotId: slotId, colleagueSlotId: 'slot-theirs' });
      asked.flush({ id: 'swap-2', status: 'PENDING' });
    });

    it.each([
      ['they are no longer on it', now([place('slot-mine', 'm-3')])],
      ['nobody is in their place', now([place('slot-mine', null)])],
      ['it was deleted', now([]).slice(0, 1)],
      ['it has started', now([place('slot-mine', ME)], { startsAt: '2026-11-25T10:00:00Z', endsAt: '2026-11-25T20:00:00Z' })],
      ['the week does not load', null],
    ])('TC-SCRUM-206-13 who asked has nothing to give when %s', async (_, shifts) => {
      const fixture = await opened();
      week().flush(shifts, shifts ? undefined : { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();
      expect(words(fixture)).toContain(SAID);
      expect(someoneElse(fixture)).toBeNull();
    });
  });

  it('shows that the asker is waiting, and lets the colleague decline', async () => {
    const waiting = await open({ kind: 'request', requestId: 'swap-1' });
    http().expectOne('/api/v1/swaps/swap-1').flush(swap('PENDING'));
    waiting.detectChanges();
    expect(text(waiting)).toContain('Waiting for an answer.');
    expect(waiting.nativeElement.querySelector('button.decline-swap')).toBeNull();

    const colleague = await open({ kind: 'request', requestId: 'swap-2' });
    http().expectOne('/api/v1/swaps/swap-2').flush({
      ...swap('PENDING'),
      id: 'swap-2',
      requesterId: 'other',
      colleagueId: ME,
    });
    colleague.detectChanges();
    colleague.nativeElement.querySelector('button.decline-swap').click();
    http()
      .expectOne({ method: 'POST', url: '/api/v1/swaps/swap-2/decline' })
      .flush({ refusalDetail: { code: 'already_asked' } }, { status: 409, statusText: 'Conflict' });
    colleague.detectChanges();
    expect(text(colleague)).toContain('already asked');

    const accepted = await open({ kind: 'request', requestId: 'swap-3' });
    http().expectOne('/api/v1/swaps/swap-3').flush({
      ...swap('PENDING'),
      id: 'swap-3',
      requesterId: 'other',
      colleagueId: ME,
    });
    accepted.detectChanges();
    accepted.nativeElement.querySelector('button.accept-swap').click();
    http()
      .expectOne({ method: 'POST', url: '/api/v1/swaps/swap-3/accept' })
      .flush({ ...swap('ACCEPTED'), id: 'swap-3', requesterId: 'other', colleagueId: ME });
    accepted.detectChanges();
    expect(text(accepted)).toContain('Done');

    const missing = await open({ kind: 'request', requestId: 'gone' });
    http().expectOne('/api/v1/swaps/gone').flush(null, { status: 404, statusText: 'Not Found' });
    missing.detectChanges();
    expect(text(missing)).toContain('Could not open this swap.');
  });

  it('TC-SCRUM-182-14 when the colleagues do not load it says so, not that the swap was refused, and "Try again" asks again', async () => {
    const fixture = await open(ask('slot-mine'));
    const options = () => http().expectOne((req) => req.url === '/api/v1/swaps/options');
    options().flush('fail', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe(
      "Could not load your colleagues' shifts. Escala is not answering. Try again in a moment.",
    );
    expect(text(fixture)).not.toContain('Nobody with the right function');

    fixture.nativeElement.querySelector('app-load-error button').click();
    fixture.detectChanges();
    expect(text(fixture)).toContain('Loading…');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeNull();
    options().flush([]);
    mySwaps().flush([]);
    fixture.detectChanges();
    expect(text(fixture)).toContain('Nobody with the right function');
  });

  it('TC-SCRUM-182-14 a swap that does not open can be tried again', async () => {
    const fixture = await open({ kind: 'request', requestId: 'swap-1' });
    http().expectOne('/api/v1/swaps/swap-1').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe(
      'Could not open this swap. There is no network. Check it, then try again.',
    );
    fixture.nativeElement.querySelector('app-load-error button').click();
    http().expectOne('/api/v1/swaps/swap-1').flush(swap('PENDING'));
    fixture.detectChanges();
    expect(text(fixture)).toContain('Waiting for an answer.');
  });

  it.each([
    ['accept', 'Could not accept this swap.'],
    ['decline', 'Could not decline this swap.'],
  ])('TC-SCRUM-182-14 when "%s" does not reach Escala, the sentence is about that', async (answer, sentence) => {
    const fixture = await open({ kind: 'request', requestId: 'swap-2' });
    http().expectOne('/api/v1/swaps/swap-2').flush({ ...swap('PENDING'), id: 'swap-2', requesterId: 'other', colleagueId: ME });
    fixture.detectChanges();
    fixture.nativeElement.querySelector(`button.${answer}-swap`).click();
    http().expectOne({ method: 'POST', url: `/api/v1/swaps/swap-2/${answer}` }).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toBe(
      `${sentence} There is no network. Check it, then try again.`,
    );
  });

  it.each([
    ['before the first of the two shifts starts', '2026-12-01T07:59:00Z', true],
    ['not once it has started', '2026-12-01T08:00:00Z', false],
  ])('TC-SCRUM-184-06a the colleague can answer %s', async (_, now, offered) => {
    vi.setSystemTime(new Date(now));
    const fixture = await open({ kind: 'request', requestId: 'swap-2' });
    http().expectOne('/api/v1/swaps/swap-2').flush({ ...swap('PENDING'), id: 'swap-2', requesterId: 'other', colleagueId: ME });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.accept-swap') !== null).toBe(offered);
    expect(fixture.nativeElement.querySelector('.decline-swap') !== null).toBe(offered);
    expect(text(fixture).includes('One of these shifts has started.')).toBe(!offered);
  });

  it('shows Done when the colleague accepts, and the no-driver sentence when it cannot be done', async () => {
    const accepted = await open({ kind: 'request', requestId: 'swap-3' });
    http().expectOne('/api/v1/swaps/swap-3').flush({
      ...swap('PENDING'),
      id: 'swap-3',
      requesterId: 'other',
      colleagueId: ME,
    });
    accepted.detectChanges();
    const accept = accepted.nativeElement.querySelector('button.accept-swap') as HTMLButtonElement;
    accept.click();
    accept.click();
    const posted = http().expectOne({ method: 'POST', url: '/api/v1/swaps/swap-3/accept' });
    posted.flush({ ...swap('ACCEPTED'), id: 'swap-3', requesterId: 'other', colleagueId: ME });
    accepted.detectChanges();
    expect(text(accepted)).toContain('Done');
    expect(accepted.nativeElement.querySelector('button.accept-swap')).toBeNull();

    const refused = await open({ kind: 'request', requestId: 'swap-4' });
    http().expectOne('/api/v1/swaps/swap-4').flush({
      ...swap('PENDING'),
      id: 'swap-4',
      requesterId: 'other',
      colleagueId: ME,
    });
    refused.detectChanges();
    refused.nativeElement.querySelector('button.accept-swap').click();
    http().expectOne({ method: 'POST', url: '/api/v1/swaps/swap-4/accept' }).flush(
      { message: "This swap can't be done: the Saturday piquete would have no driver." },
      { status: 409, statusText: 'Conflict' },
    );
    refused.detectChanges();
    expect(text(refused)).toContain('the Saturday piquete would have no driver');
    expect(refused.nativeElement.querySelector('button.accept-swap')).not.toBeNull();
  });

  describe('while both members are checked (SCRUM-187)', () => {
    const asked = { ...swap('PENDING'), id: 'swap-5', requesterId: 'other', colleagueId: ME };

    afterEach(() => vi.useRealTimers());

    async function accepted() {
      const fixture = await open({ kind: 'request', requestId: 'swap-5' });
      http().expectOne('/api/v1/swaps/swap-5').flush(asked);
      fixture.detectChanges();
      vi.useFakeTimers({ now: NOW });
      acceptButton(fixture).click();
      http().expectOne({ method: 'POST', url: '/api/v1/swaps/swap-5/accept' }).flush(asked, { status: 202, statusText: 'Accepted' });
      fixture.detectChanges();
      return fixture;
    }

    function acceptButton(fixture: Awaited<ReturnType<typeof open>>): HTMLButtonElement {
      return fixture.nativeElement.querySelector('button.accept-swap');
    }

    function read(answer: object): void {
      vi.advanceTimersByTime(1000);
      http().expectOne('/api/v1/swaps/swap-5').flush(answer);
    }

    it('TC-SCRUM-187-02 shows Done once the swap is applied, with no reload', async () => {
      const fixture = await accepted();
      expect(text(fixture)).toContain('Checking both shifts…');
      expect(acceptButton(fixture).getAttribute('aria-disabled')).toBe('true'); // It keeps the focus (SCRUM-189)
      acceptButton(fixture).click();
      http().expectNone({ method: 'POST', url: '/api/v1/swaps/swap-5/accept' });

      read(asked);
      fixture.detectChanges();
      expect(text(fixture)).not.toContain('Done');
      read({ ...asked, status: 'ACCEPTED' });
      fixture.detectChanges();

      expect(text(fixture)).toContain('Done');
      expect(text(fixture)).not.toContain('Checking');
      vi.advanceTimersByTime(5000);
      http().expectNone('/api/v1/swaps/swap-5');
    });

    it('TC-SCRUM-206-14 says that a shift changed when the swap ends during the check', async () => {
      const fixture = await accepted();
      read({ ...asked, status: 'REJECTED', shiftChanged: true });
      fixture.detectChanges();
      expect(words(fixture)).toContain("This swap can't be done. One of the two shifts changed.");
      expect(acceptButton(fixture)).toBeNull();
    });

    it('TC-SCRUM-187-07 stops when the check failed, and the colleague can accept again', async () => {
      const fixture = await accepted();
      read({ ...asked, checkFailed: true });
      fixture.detectChanges();
      expect(text(fixture)).toContain("We couldn't check this swap. Try again.");
      expect(acceptButton(fixture).getAttribute('aria-disabled')).toBeNull();
      vi.advanceTimersByTime(5000);
      http().expectNone('/api/v1/swaps/swap-5');

      acceptButton(fixture).click();
      http().expectOne({ method: 'POST', url: '/api/v1/swaps/swap-5/accept' }).flush(asked, { status: 202, statusText: 'Accepted' });
      read({ ...asked, status: 'ACCEPTED' });
      fixture.detectChanges();
      expect(text(fixture)).toContain('Done');
      beforeTheShifts();

      const asker = await open({ kind: 'request', requestId: 'swap-6' });
      http().expectOne('/api/v1/swaps/swap-6').flush({ ...swap('PENDING'), checkFailed: true });
      asker.detectChanges();
      expect(text(asker)).toContain("We couldn't check this swap. Your colleague can try again.");
      expect(acceptButton(asker)).toBeNull();
    });

    it('TC-SCRUM-187-01 shows why the swap is refused, to the colleague and to the member who asked', async () => {
      const fixture = await accepted();
      read({ ...asked, refusal: 'Unavailable then.' });
      fixture.detectChanges();
      expect(text(fixture)).toContain("This swap can't be done. Unavailable then.");
      beforeTheShifts();

      const asker = await open({ kind: 'request', requestId: 'swap-6' });
      http().expectOne('/api/v1/swaps/swap-6').flush({ ...swap('PENDING'), refusal: 'Unavailable then.' });
      asker.detectChanges();
      expect(text(asker)).toContain("This swap can't be done. Unavailable then.");
      expect(text(asker)).not.toContain('Waiting for an answer.');
    });
  });

  function error(body: unknown): HttpErrorResponse {
    return new HttpErrorResponse({ status: 409, error: body });
  }

  function swap(status: 'PENDING' | 'DECLINED' | 'ACCEPTED') {
    return {
      id: 'swap-1',
      status,
      requesterId: ME,
      colleagueId: 'm-2',
      requesterName: 'Synthetic Member',
      colleagueName: 'Synthetic Colleague',
      requesterRole: 'DRIVER',
      requesterStartsAt: '2026-12-05T20:00:00Z',
      requesterEndsAt: '2026-12-06T08:00:00Z',
      colleagueRole: 'DRIVER',
      colleagueStartsAt: '2026-12-01T08:00:00Z',
      colleagueEndsAt: '2026-12-01T20:00:00Z',
      requesterSlotId: 'slot-mine',
      colleagueSlotId: 'slot-theirs',
      week: '2026-W49',
    };
  }

  async function open(data: SwapDialogData): Promise<ComponentFixture<SwapDialog>> {
    localStorage.clear();
    signInAs('MEMBER');
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [SwapDialog],
      providers: [
        ...testProviders,
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: () => undefined } },
      ],
    }).compileComponents();
    configured = true;
    const fixture = TestBed.createComponent(SwapDialog);
    fixture.detectChanges();
    return fixture;
  }

  /** The colleagues' shifts for one of mine, and no swap asked for before. */
  function offered(options: object[]): void {
    http().expectOne((req) => req.url === '/api/v1/swaps/options').flush(options);
    mySwaps().flush([]);
  }

  // Asked for again by "Try again": the one before was cancelled
  function mySwaps() {
    return http().match((req) => req.method === 'GET' && req.url === '/api/v1/swaps').find((each) => !each.cancelled)!;
  }

  /** What a shift passes to ask to swap it. */
  function ask(slotId: string): SwapDialogData {
    return { kind: 'ask', slotId, shift: () => 'Crew member, Saturday 28 November, 08:00 – 20:00' };
  }

  /** A colleague's shift that can be asked for. */
  function option() {
    return {
      slotId: 'slot-theirs',
      memberId: 'm-2',
      memberName: 'Synthetic Colleague',
      role: 'CREW_MEMBER',
      startsAt: '2026-12-01T08:00:00Z',
      endsAt: '2026-12-01T20:00:00Z',
    };
  }

  function text(fixture: ComponentFixture<SwapDialog>): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function words(fixture: ComponentFixture<SwapDialog>): string {
    return text(fixture).replace(/\s+/g, ' ');
  }
});
