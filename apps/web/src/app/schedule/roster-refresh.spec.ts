import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { LAST_PIQUETES_KEY } from '../auth/auth.service';
import { NotificationBell } from '../notifications/notification-bell';
import { AppNotification } from '../notifications/notification.service';
import { http, isWeekRequest, signInAs, testProviders, weekRequest } from '../testing/test-support';
import { WeekSchedule } from './week-schedule';

const ME = '00000000-0000-4000-8000-000000000001';
const COLLEAGUE = '00000000-0000-4000-8000-000000000009';

/**
 * The week on screen after a cover or a swap accepted from the bell (SCRUM-176), with no reload of the page.
 *
 * The clock is fixed on Wednesday 2026-11-25, in week 2026-W48 (23 to 29 November).
 */
describe('The week on screen after an accept in the bell', () => {
  let bell: ComponentFixture<NotificationBell>;
  let week: ComponentFixture<WeekSchedule>;

  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T10:00:00Z'));
    await TestBed.configureTestingModule({
      imports: [NotificationBell, WeekSchedule],
      providers: [...testProviders, { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    }).compileComponents();
    signInAs('MEMBER');
  });

  afterEach(() => {
    http().verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  // A shift from 08:00 to 20:00 with one crew member slot: open, or held by a member
  function shift(id: string, date: string, holder: string | null = null) {
    return {
      id,
      dutyDate: date,
      period: 'DAY',
      startsAt: `${date}T08:00:00Z`,
      endsAt: `${date}T20:00:00Z`,
      minimumCrew: 1,
      slots: [
        {
          id: `slot-${id}`,
          role: 'CREW_MEMBER',
          status: holder ? 'CONFIRMED' : 'OPEN',
          memberId: holder,
          memberName: holder === ME ? 'Synthetic Member' : holder && 'Synthetic Colleague',
        },
      ],
    };
  }

  function asked(change: Partial<AppNotification>): AppNotification {
    return {
      id: 'n-1',
      type: 'COVER_REQUESTED',
      week: '2026-W48',
      role: 'CREW_MEMBER',
      coverRequestId: 'c-1',
      startsAt: '2026-11-27T08:00:00Z',
      endsAt: '2026-11-27T20:00:00Z',
      createdAt: '2026-11-25T09:00:00Z',
      read: true,
      ...change,
    };
  }

  const swap = asked({
    type: 'SWAP_REQUESTED',
    coverRequestId: null,
    swapRequestId: 'swap-1',
    counterpartRole: 'CREW_MEMBER',
    previousStartsAt: '2026-11-28T08:00:00Z',
    previousEndsAt: '2026-11-28T20:00:00Z',
  });

  // Opens the page on this week, with the bell's list open on one notification
  function open(notification: AppNotification, piquetes: object[]) {
    week = TestBed.createComponent(WeekSchedule);
    week.detectChanges();
    answerWeek('2026-W48', piquetes);
    openBell(notification);
  }

  function openBell(notification: AppNotification) {
    bell = TestBed.createComponent(NotificationBell);
    bell.detectChanges();
    vi.advanceTimersByTime(0); // The first request goes at once
    http().expectOne('/api/v1/notifications').flush([notification]);
    bell.detectChanges();
    (bell.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.bell')!.click();
    bell.detectChanges();
    // The list reads the swap it asks about (SCRUM-184)
    http()
      .match('/api/v1/swaps/swap-1')
      .forEach((read) => read.flush({ status: 'PENDING', requesterName: 'Synthetic Colleague' }));
    bell.detectChanges();
  }

  function answerWeek(expected: string, piquetes: object[]) {
    const request = weekRequest();
    expect(request.request.params.get('week')).toBe(expected);
    request.flush(piquetes);
    week.detectChanges();
  }

  function acceptInBell(selector: string, url: string, body: object, status: number) {
    document.querySelector<HTMLButtonElement>(`.panel ${selector}`)!.click();
    http().expectOne({ method: 'POST', url }).flush(body, { status, statusText: String(status) });
    bell.detectChanges();
  }

  function acceptCover(body: object = { coverRequestId: 'c-1' }, status = 200) {
    acceptInBell('button.accept', '/api/v1/cover-requests/c-1/accept', body, status);
  }

  function note() {
    return document.querySelector('.panel .cover-note')?.textContent?.trim();
  }

  function card(id: string): string {
    return week.nativeElement.querySelector(`[data-shift-id="${id}"]`)?.textContent?.replace(/\s+/g, ' ') ?? '';
  }

  // Shows the week after (1) or before (-1), by its arrow
  function moveWeek(direction: 1 | -1) {
    const label = direction === 1 ? 'Next week' : 'Previous week';
    week.nativeElement.querySelector(`button[aria-label="${label}"]`).click();
    week.detectChanges();
  }

  it('TC-SCRUM-176-01 shows the slot filled with the member after Accept, also when read offline later (RNF06)', () => {
    open(asked({}), [shift('fri', '2026-11-27')]);
    expect(card('fri')).toContain('Needs 1 crew member');
    expect(card('fri')).not.toContain('You');

    acceptCover();
    answerWeek('2026-W48', [shift('fri', '2026-11-27', ME)]);

    expect(note()).toBe('You are covering this shift.');
    expect(card('fri')).toContain('You · Crew member');
    expect(card('fri')).toContain('Full');

    // The app opened again with no network: only what was kept on the device is left
    expect(JSON.parse(localStorage.getItem(LAST_PIQUETES_KEY)!).piquetes[0].slots[0].memberId).toBe(ME);
  });

  it('TC-SCRUM-176-02 says a colleague was first and shows the slot as the server has it (UC03, 3a)', () => {
    open(asked({}), [shift('fri', '2026-11-27')]);

    acceptCover({ status: 409, code: 'already_filled' }, 409);
    answerWeek('2026-W48', [shift('fri', '2026-11-27', COLLEAGUE)]);

    expect(note()).toBe('Someone else covered it first.');
    expect(card('fri')).toContain('Full');
    expect(card('fri')).not.toContain('You');
  });

  it('TC-SCRUM-176-03 leaves this week as it was when the slot is in another week, filled there when it is opened', () => {
    const thisWeek = [shift('fri', '2026-11-27')];
    week = TestBed.createComponent(WeekSchedule);
    week.detectChanges();
    answerWeek('2026-W48', thisWeek);
    // The other week was already seen, with the slot open, before the accept
    moveWeek(1);
    answerWeek('2026-W49', [shift('sat', '2026-12-05')]);
    expect(card('sat')).toContain('Needs 1 crew member');
    moveWeek(-1);
    answerWeek('2026-W48', thisWeek);
    const before = card('fri');

    openBell(asked({ week: '2026-W49', startsAt: '2026-12-05T08:00:00Z', endsAt: '2026-12-05T20:00:00Z' }));
    acceptCover();
    answerWeek('2026-W48', thisWeek);
    expect(card('fri')).toBe(before);

    moveWeek(1);
    answerWeek('2026-W49', [shift('sat', '2026-12-05', ME)]);
    expect(card('sat')).toContain('You · Crew member');
  });

  it('shows the slot filled when the member accepts on another page and then opens the schedule', () => {
    open(asked({}), [shift('fri', '2026-11-27')]);
    week.destroy();

    acceptCover();
    http().expectNone(isWeekRequest);

    week = TestBed.createComponent(WeekSchedule);
    week.detectChanges();
    answerWeek('2026-W48', [shift('fri', '2026-11-27', ME)]);
    expect(card('fri')).toContain('You · Crew member');
  });

  it('does not load the week again when Accept could not be sent', () => {
    open(asked({}), [shift('fri', '2026-11-27')]);

    acceptCover({}, 503);

    expect(note()).toBe('Could not accept. Try again.');
    http().expectNone(isWeekRequest);
  });

  it('shows the shifts exchanged after a swap is accepted in the bell', () => {
    open(swap, [shift('fri', '2026-11-27', COLLEAGUE), shift('sat', '2026-11-28', ME)]);

    acceptInBell('button.accept-swap', '/api/v1/swaps/swap-1/accept', { status: 'ACCEPTED' }, 200);
    answerWeek('2026-W48', [shift('fri', '2026-11-27', ME), shift('sat', '2026-11-28', COLLEAGUE)]);

    expect(card('fri')).toContain('You · Crew member');
    expect(card('sat')).not.toContain('You');
  });

  it('shows the shifts exchanged after a swap is accepted in its dialog', () => {
    open(swap, [shift('fri', '2026-11-27', COLLEAGUE), shift('sat', '2026-11-28', ME)]);
    const request = {
      id: 'swap-1',
      status: 'PENDING',
      requesterId: COLLEAGUE,
      colleagueId: ME,
      requesterName: 'Synthetic Colleague',
      colleagueName: 'Synthetic Member',
      requesterRole: 'CREW_MEMBER',
      colleagueRole: 'CREW_MEMBER',
      requesterStartsAt: '2026-11-27T08:00:00Z',
      requesterEndsAt: '2026-11-27T20:00:00Z',
      colleagueStartsAt: '2026-11-28T08:00:00Z',
      colleagueEndsAt: '2026-11-28T20:00:00Z',
      requesterSlotId: 'slot-fri',
      colleagueSlotId: 'slot-sat',
      week: '2026-W48',
    };

    document.querySelector<HTMLButtonElement>('.panel button.row')!.click();
    http().expectOne('/api/v1/swaps/swap-1').flush(request);
    TestBed.tick();
    document.querySelector<HTMLButtonElement>('mat-dialog-container button.accept-swap')!.click();
    http().expectOne({ method: 'POST', url: '/api/v1/swaps/swap-1/accept' }).flush({ ...request, status: 'ACCEPTED' });
    answerWeek('2026-W48', [shift('fri', '2026-11-27', ME), shift('sat', '2026-11-28', COLLEAGUE)]);

    expect(card('fri')).toContain('You · Crew member');
    expect(card('sat')).not.toContain('You');
  });
});
