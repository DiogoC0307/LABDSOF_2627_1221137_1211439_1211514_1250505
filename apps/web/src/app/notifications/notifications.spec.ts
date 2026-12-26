import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { mondayOfIsoWeek } from '../schedule/iso-week';
import { http, signInAs, testProviders } from '../testing/test-support';
import { NotificationBell } from './notification-bell';
import { coverAnswer, groupNotifications, notificationAge, notificationCopy, notificationLook } from './notification-text';
import { AppNotification, MARK_READ_FAILED, NOTIFICATIONS_EVERY_MS, NotificationService } from './notification.service';

/** The member's notifications: what they say, when they arrived, how they are grouped, and the bell. */
describe('Notifications', () => {
  function notification(change: Partial<AppNotification>): AppNotification {
    return {
      id: 'n-1',
      type: 'WEEKLY_SCHEDULE_PUBLISHED',
      week: '2026-W49',
      createdAt: '2026-11-25T14:32:00Z',
      read: false,
      ...change,
    };
  }

  describe('their title and detail', () => {
    it('says the week is published and how many shifts the member is on, when that is known', () => {
      expect(notificationCopy(notification({ shiftCount: 3 }))).toEqual({
        title: 'Schedule published',
        detail: '30 Nov – 6 Dec 2026 is ready. You are on 3 shifts.',
      });
      expect(notificationCopy(notification({ shiftCount: 1 })).detail).toBe('30 Nov – 6 Dec 2026 is ready. You are on 1 shift.');
      expect(notificationCopy(notification({ shiftCount: null })).detail).toBe('30 Nov – 6 Dec 2026 is ready.');
    });

    it('says what the times of a shift are now and were before', () => {
      expect(
        notificationCopy(
          notification({
            type: 'SHIFT_TIMES_CHANGED',
            startsAt: '2026-12-03T08:00:00Z',
            endsAt: '2026-12-03T20:00:00Z',
            previousStartsAt: '2026-12-03T08:00:00Z',
            previousEndsAt: '2026-12-03T16:00:00Z',
          }),
        ),
      ).toEqual({ title: 'Your shift changed', detail: 'Thu 3 Dec is now 08:00 – 20:00 (was 08:00 – 16:00).' });
    });

    it('says which shift the member was put on, taken off or lost, on the Lisbon clock', () => {
      expect(
        notificationCopy(notification({ type: 'ADDED_TO_SHIFT', startsAt: '2026-12-05T20:00:00Z', endsAt: '2026-12-06T00:00:00Z' })),
      ).toEqual({ title: 'You were assigned to a shift', detail: 'Sat 5 Dec, 20:00 – 24:00' });
      expect(
        notificationCopy(notification({ type: 'REMOVED_FROM_SHIFT', startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-01T08:00:00Z' })),
      ).toEqual({ title: 'You were taken off a shift', detail: 'Tue 1 Dec, 00:00 – 08:00' });
      expect(
        notificationCopy(notification({ type: 'SHIFT_CANCELLED', startsAt: '2026-12-02T20:00:00Z', endsAt: '2026-12-03T08:00:00Z' })),
      ).toEqual({ title: 'Your shift was cancelled', detail: 'Wed 2 Dec, 20:00 – 08:00 (next day)' });
      // Summer time: 07:00 UTC is 08:00 in Lisbon
      expect(
        notificationCopy(notification({ type: 'ADDED_TO_SHIFT', startsAt: '2027-06-30T07:00:00Z', endsAt: '2027-06-30T19:00:00Z' })).detail,
      ).toBe('Wed 30 Jun, 08:00 – 20:00');
    });

    it('TC-SCRUM-84 says when the extra hours were, and what became of them', () => {
      const words = (type: AppNotification['type'], note?: string) =>
        notificationCopy(
          notification({ type, note, extraHoursId: 'x-1', startsAt: '2026-12-08T21:00:00Z', endsAt: '2026-12-08T23:00:00Z' }),
        );
      const when = 'Tue 8 Dec, 21:00 – 23:00';
      expect(words('EXTRA_HOURS_REQUESTED')).toEqual({ title: 'Extra hours to approve', detail: `${when}. Open to decide.` });
      expect(words('EXTRA_HOURS_CONTESTED').title).toBe('Extra hours contested');
      expect(words('EXTRA_HOURS_APPROVED')).toEqual({ title: 'Extra hours approved', detail: when });
      expect(words('EXTRA_HOURS_REJECTED', 'No').detail).toBe(`${when}. Rejected: No. Open to contest it.`);
      expect(words('EXTRA_HOURS_REJECTED_AGAIN', 'No').detail).toBe(`${when}. Rejected: No. This is final in Escala.`);
    });

    it('TC-SCRUM-83-01 warns the supervisor with the sentence the API wrote, which names only that member', () => {
      const sentence =
        "Ana Silva has covered 5 shifts in December, more than twice the corps' average (2). Consider asking other members.";
      expect(notificationCopy(notification({ type: 'COVER_OVERLOAD', shiftCount: 5, note: sentence }))).toEqual({
        title: 'A member is covering often',
        detail: sentence,
      });
      expect(notificationLook('COVER_OVERLOAD').icon).toBe('warning');
    });

    it('TC-SCRUM-72-05 asks a member to cover a slot, with its function and times, on the Lisbon clock', () => {
      expect(
        notificationCopy(
          notification({
            type: 'COVER_REQUESTED',
            role: 'DRIVER',
            coverRequestId: 'c-1',
            startsAt: '2026-12-05T20:00:00Z',
            endsAt: '2026-12-06T08:00:00Z',
          }),
        ),
      ).toEqual({ title: 'Can you cover a shift?', detail: 'Driver, Sat 5 Dec, 20:00 – 08:00 (next day)' });
    });

    it('TC-SCRUM-72-06 tells the supervisor a slot opened, and why nobody covers it yet', () => {
      const slot = { role: 'CREW_CHIEF' as const, startsAt: '2026-12-05T20:00:00Z', endsAt: '2026-12-06T08:00:00Z' };
      expect(notificationCopy(notification({ type: 'SLOT_OPENED', reason: 'CANNOT_COME', ...slot }))).toEqual({
        title: 'A slot is open',
        detail: "Crew chief, Sat 5 Dec, 20:00 – 08:00 (next day). The member can't come; others are being asked.",
      });
      expect(notificationCopy(notification({ type: 'SLOT_OPENED', reason: 'NO_ANSWER', ...slot }))).toEqual({
        title: 'A slot is open',
        detail: "Crew chief, Sat 5 Dec, 20:00 – 08:00 (next day). The member didn't confirm; others are being asked.",
      });
      expect(notificationCopy(notification({ type: 'COVER_ESCALATED', reason: 'NO_CANDIDATES', ...slot }))).toEqual({
        title: 'Nobody can cover',
        detail: 'Crew chief, Sat 5 Dec, 20:00 – 08:00 (next day). No member is free and qualified.',
      });
      expect(notificationCopy(notification({ type: 'COVER_ESCALATED', reason: 'NO_ACCEPTANCE', ...slot }))).toEqual({
        title: 'Nobody has covered yet',
        detail: 'Crew chief, Sat 5 Dec, 20:00 – 08:00 (next day). Nobody accepted in time.',
      });
    });

    it('TC-SCRUM-68-01 names both shifts when a colleague is asked to swap', () => {
      expect(
        notificationCopy(
          notification({
            type: 'SWAP_REQUESTED',
            role: 'DRIVER',
            counterpartRole: 'DRIVER',
            swapRequestId: 'swap-1',
            startsAt: '2026-12-05T20:00:00Z',
            endsAt: '2026-12-06T08:00:00Z',
            previousStartsAt: '2026-12-01T08:00:00Z',
            previousEndsAt: '2026-12-01T20:00:00Z',
          }),
        ),
      ).toEqual({
        title: 'Can you swap shifts?',
        detail:
          'Yours: Driver, Tue 1 Dec, 08:00 – 20:00. Theirs: Driver, Sat 5 Dec, 20:00 – 08:00 (next day).',
      });
      expect(
        notificationCopy(
          notification({
            type: 'SWAP_DECLINED',
            role: 'DRIVER',
            counterpartRole: 'DRIVER',
            startsAt: '2026-12-05T20:00:00Z',
            endsAt: '2026-12-06T08:00:00Z',
            previousStartsAt: '2026-12-01T08:00:00Z',
            previousEndsAt: '2026-12-01T20:00:00Z',
          }),
        ).title,
      ).toBe('Swap declined');
      expect(
        notificationCopy(
          notification({
            type: 'SWAP_APPLIED',
            role: 'DRIVER',
            counterpartRole: 'DRIVER',
            startsAt: '2026-12-05T20:00:00Z',
            endsAt: '2026-12-06T08:00:00Z',
            previousStartsAt: '2026-12-01T08:00:00Z',
            previousEndsAt: '2026-12-01T20:00:00Z',
          }),
        ),
      ).toEqual({
        title: 'Swap done',
        detail: 'Driver, Sat 5 Dec, 20:00 – 08:00 (next day) and Driver, Tue 1 Dec, 08:00 – 20:00.',
      });
    });

    it('TC-SCRUM-73-01 tells the member who could not come, the others asked and the supervisor that the shift is covered', () => {
      expect(
        notificationCopy(
          notification({
            type: 'COVER_FILLED',
            role: 'DRIVER',
            coverRequestId: 'c-1',
            startsAt: '2026-12-05T20:00:00Z',
            endsAt: '2026-12-06T08:00:00Z',
          }),
        ),
      ).toEqual({ title: 'Shift covered', detail: 'Driver, Sat 5 Dec, 20:00 – 08:00 (next day). Someone accepted it.' });
    });

    it('finds the Monday of an ISO week, across years', () => {
      expect(mondayOfIsoWeek('2026-W49')).toBe('2026-11-30');
      expect(mondayOfIsoWeek('2026-W53')).toBe('2026-12-28');
      expect(mondayOfIsoWeek('2027-W01')).toBe('2027-01-04');
    });
  });

  describe('when they arrived', () => {
    const now = new Date('2026-11-25T15:00:00Z'); // A Wednesday

    it('counts minutes and hours today', () => {
      expect(notificationAge('2026-11-25T14:59:30Z', now)).toBe('Just now');
      expect(notificationAge('2026-11-25T15:00:05Z', now)).toBe('Just now'); // a device clock a little behind
      expect(notificationAge('2026-11-25T14:59:00Z', now)).toBe('1 minute ago');
      expect(notificationAge('2026-11-25T14:50:00Z', now)).toBe('10 minutes ago');
      expect(notificationAge('2026-11-25T14:00:00Z', now)).toBe('1 hour ago');
      expect(notificationAge('2026-11-25T13:00:00Z', now)).toBe('2 hours ago');
      expect(notificationAge('2026-11-25T00:10:00Z', now)).toBe('14 hours ago');
    });

    it('says "Yesterday", then the weekday for a week, then the date, with the year when it is another year', () => {
      expect(notificationAge('2026-11-24T20:00:00Z', now)).toBe('Yesterday');
      expect(notificationAge('2026-11-23T10:00:00Z', now)).toBe('Monday');
      expect(notificationAge('2026-11-19T10:00:00Z', now)).toBe('Thursday');
      expect(notificationAge('2026-11-18T10:00:00Z', now)).toBe('Wed 18 Nov');
      expect(notificationAge('2025-11-22T10:00:00Z', now)).toBe('Sat 22 Nov 2025');
    });

    it('goes by the Lisbon calendar, in winter and summer time', () => {
      expect(notificationAge('2026-11-24T23:00:00Z', new Date('2026-11-25T00:30:00Z'))).toBe('Yesterday');
      // 01:30 on 1 July in Lisbon (UTC+1): 23:00 the day before is yesterday, 00:10 the same day is today
      const summer = new Date('2026-07-01T00:30:00Z');
      expect(notificationAge('2026-06-30T22:00:00Z', summer)).toBe('Yesterday');
      expect(notificationAge('2026-06-30T23:10:00Z', summer)).toBe('1 hour ago');
    });
  });

  describe('their groups', () => {
    it('puts the unread under "New" and the read under "Earlier", each newest first', () => {
      const { fresh, earlier } = groupNotifications([
        notification({ id: 'old-unread', createdAt: '2026-11-20T10:00:00Z' }),
        notification({ id: 'read', createdAt: '2026-11-24T10:00:00Z', read: true }),
        notification({ id: 'new-unread', createdAt: '2026-11-25T10:00:00Z' }),
        notification({ id: 'old-read', createdAt: '2026-11-19T10:00:00Z', read: true }),
      ]);
      expect(fresh.map((each) => each.id)).toEqual(['new-unread', 'old-unread']);
      expect(earlier.map((each) => each.id)).toEqual(['read', 'old-read']);
    });

    it('keeps under "New" those read while the list is open', () => {
      const { fresh, earlier } = groupNotifications(
        [notification({ id: 'opened', read: true }), notification({ id: 'other', read: true, createdAt: '2026-11-01T10:00:00Z' })],
        new Set(['opened']),
      );
      expect(fresh.map((each) => each.id)).toEqual(['opened']);
      expect(earlier.map((each) => each.id)).toEqual(['other']);
    });

    it('has empty groups when there are none', () => {
      expect(groupNotifications([])).toEqual({ fresh: [], earlier: [] });
    });
  });

  describe('the bell', () => {
    let fixture: ComponentFixture<NotificationBell>;

    beforeEach(async () => {
      localStorage.clear();
      signInAs('MEMBER');
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-25T15:00:00Z'));
      await TestBed.configureTestingModule({ imports: [NotificationBell], providers: testProviders }).compileComponents();
      fixture = TestBed.createComponent(NotificationBell);
      fixture.detectChanges();
      vi.advanceTimersByTime(0); // The first request goes at once
    });

    afterEach(() => {
      http().verify();
      vi.useRealTimers();
      localStorage.clear();
    });

    function bell(): HTMLButtonElement {
      return (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.bell')!;
    }

    function panel(): HTMLElement | null {
      return document.querySelector<HTMLElement>('.panel');
    }

    function rows(): HTMLButtonElement[] {
      return Array.from(document.querySelectorAll<HTMLButtonElement>('.panel button.row'));
    }

    function answer(list: AppNotification[]) {
      http().expectOne('/api/v1/notifications').flush(list);
      fixture.detectChanges();
    }

    function openList() {
      bell().click();
      fixture.detectChanges();
    }

    function button(text: string): HTMLButtonElement {
      return Array.from(document.querySelectorAll<HTMLButtonElement>('.panel button')).find(
        (each) => each.textContent?.trim() === text,
      )!;
    }

    it('asks for the notifications at once and every 30 seconds, and shows how many are unread', () => {
      answer([notification({ id: 'n-1' }), notification({ id: 'n-2', read: true })]);
      expect(bell().getAttribute('aria-label')).toBe('Notifications, 1 unread');
      expect(bell().getAttribute('aria-haspopup')).toBe('dialog');
      expect(bell().querySelector('.badge')?.textContent).toBe('1');

      vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS - 1);
      http().expectNone('/api/v1/notifications');
      vi.advanceTimersByTime(1);
      answer([notification({ id: 'n-3' }), notification({ id: 'n-1' }), notification({ id: 'n-2', read: true })]);
      expect(bell().getAttribute('aria-label')).toBe('Notifications, 2 unread');
    });

    it('hides the badge when none are unread, and shows "9+" above nine', () => {
      answer([notification({ read: true })]);
      expect(bell().querySelector('.badge')).toBeNull();
      expect(bell().getAttribute('aria-label')).toBe('Notifications');

      vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
      answer(Array.from({ length: 10 }, (_, index) => notification({ id: `n-${index}` })));
      expect(bell().querySelector('.badge')?.textContent).toBe('9+');
    });

    it('opens the list without marking anything read, unread under "New" and read under "Earlier"', () => {
      answer([
        notification({ id: 'n-1', shiftCount: 2 }),
        notification({
          id: 'n-2',
          type: 'SHIFT_CANCELLED',
          startsAt: '2026-11-20T08:00:00Z',
          endsAt: '2026-11-20T20:00:00Z',
          createdAt: '2026-11-20T09:00:00Z',
          read: true,
        }),
      ]);
      openList();
      http().expectNone((req) => req.method === 'POST');

      expect(bell().getAttribute('aria-expanded')).toBe('true');
      expect(panel()?.getAttribute('role')).toBe('dialog');
      expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual(['New', 'Earlier']);
      const [unread, read] = rows();
      expect(unread.textContent).toContain('Schedule published');
      expect(unread.textContent).toContain('30 Nov – 6 Dec 2026 is ready. You are on 2 shifts.');
      expect(unread.textContent).toContain('28 minutes ago');
      expect(unread.classList).toContain('row--unread');
      expect(unread.querySelector('.dot')?.getAttribute('aria-label')).toBe('Unread');
      expect(read.textContent).toContain('Your shift was cancelled');
      expect(read.textContent).toContain('Fri 20 Nov, 08:00 – 20:00');
      expect(read.textContent).toContain('Friday');
      expect(read.querySelector('.dot')).toBeNull();
      expect(button('Mark all as read')).toBeDefined();
    });

    it('TC-SCRUM-84-01 extra hours open their page and close the list; they are not decided here', () => {
      const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      answer([
        notification({
          type: 'EXTRA_HOURS_REQUESTED',
          extraHoursId: 'x-1',
          startsAt: '2026-11-24T21:00:00Z',
          endsAt: '2026-11-24T23:00:00Z',
          read: true,
        }),
      ]);
      openList();
      expect(button('Approve')).toBeUndefined();
      rows()[0].click();
      fixture.detectChanges();
      expect(go).toHaveBeenCalledWith('/extra-hours');
      expect(panel()).toBeNull();
    });

    it('leaves out the "New" label when nothing is unread, and "Mark all as read" too', () => {
      answer([notification({ read: true })]);
      openList();
      expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual(['Earlier']);
      expect(button('Mark all as read')).toBeUndefined();
    });

    it('marks one read when it is opened, and keeps it under "New" while the list is open', () => {
      answer([notification({ id: 'n-1' }), notification({ id: 'n-2', createdAt: '2026-11-25T14:00:00Z' })]);
      openList();

      rows()[0].click();
      fixture.detectChanges();
      http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/notifications/n-1/read').flush(null);
      fixture.detectChanges();

      expect(bell().getAttribute('aria-label')).toBe('Notifications, 1 unread');
      expect(rows()[0].classList).not.toContain('row--unread');
      expect(rows()[0].querySelector('.dot')).toBeNull();
      expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual(['New']);
      expect(panel()).not.toBeNull();

      // Opened again, the read one is under "Earlier"
      bell().click();
      fixture.detectChanges();
      openList();
      expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual(['New', 'Earlier']);
    });

    it('marks all read at once, and puts them back with a message when the server refuses', () => {
      answer([notification({ id: 'n-1' }), notification({ id: 'n-2' })]);
      openList();

      button('Mark all as read').click();
      fixture.detectChanges();
      expect(bell().querySelector('.badge')).toBeNull();
      expect(button('Mark all as read')).toBeUndefined();
      expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual(['Earlier']);

      http()
        .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/notifications/read')
        .flush('', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();
      expect(bell().querySelector('.badge')?.textContent).toBe('2');
      expect(document.querySelector('.mat-mdc-snack-bar-container')?.textContent).toContain(MARK_READ_FAILED);
    });

    it('says when there are none, with no "Mark all as read"', () => {
      answer([]);
      openList();
      expect(panel()?.textContent).toContain("You're all caught up");
      expect(panel()?.textContent).toContain(
        "We'll tell you here when a week's schedule is published or one of your shifts changes.",
      );
      expect(button('Mark all as read')).toBeUndefined();
    });

    it('shows grey rows while loading, and "Try again" when loading failed', () => {
      openList();
      expect(document.querySelectorAll('.panel .row--skeleton')).toHaveLength(3);

      http().expectOne('/api/v1/notifications').flush('', { status: 503, statusText: 'Service Unavailable' });
      fixture.detectChanges();
      expect(panel()?.textContent).toContain("Couldn't load notifications.");

      button('Try again').click();
      vi.advanceTimersByTime(0);
      fixture.detectChanges();
      expect(document.querySelectorAll('.panel .row--skeleton')).toHaveLength(3);
      answer([notification({})]);
      expect(rows()).toHaveLength(1);
    });

    it('closes on Escape and on the bell, and gives focus back to the bell', () => {
      answer([notification({})]);
      openList();
      panel()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      fixture.detectChanges();
      expect(panel()).toBeNull();
      expect(bell().getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(bell());

      openList();
      bell().click();
      fixture.detectChanges();
      expect(panel()).toBeNull();
    });

    it('forgets them when the member signs out, and stops asking', () => {
      answer([notification({})]);
      TestBed.inject(AuthService).session.set(null);
      TestBed.tick();
      vi.advanceTimersByTime(0);
      fixture.detectChanges();
      expect(TestBed.inject(NotificationService).list()).toEqual([]);
      expect(bell().querySelector('.badge')).toBeNull();

      vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS * 2);
      http().expectNone('/api/v1/notifications');
    });

    it('tries again at the next tick when a request fails', () => {
      http().expectOne('/api/v1/notifications').flush('', { status: 503, statusText: 'Service Unavailable' });
      vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
      answer([notification({})]);
      expect(bell().querySelector('.badge')?.textContent).toBe('1');
    });

    describe('a request to cover', () => {
      const asked = notification({
        id: 'n-9',
        type: 'COVER_REQUESTED',
        role: 'DRIVER',
        coverRequestId: 'c-1',
        startsAt: '2026-12-05T20:00:00Z',
        endsAt: '2026-12-06T08:00:00Z',
      });

      function accept(): void {
        button('Accept').click();
        fixture.detectChanges();
      }

      function accepted(answer: object, status = 200, statusText = 'OK'): void {
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/notifications/n-9/read').flush(null);
        http()
          .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/cover-requests/c-1/accept')
          .flush(answer, { status, statusText });
        fixture.detectChanges();
      }

      function note(): string | undefined {
        return document.querySelector('.panel .cover-note')?.textContent?.trim();
      }

      it('TC-SCRUM-73-07 is accepted in one tap from the bell, and says the shift is theirs', () => {
        answer([asked]);
        openList();

        accept();
        expect(button('Accept').disabled).toBe(true);
        accepted({ coverRequestId: 'c-1', slotId: 's-1', assignmentId: 'a-1' });

        expect(button('Accept')).toBeUndefined();
        expect(note()).toBe('You are covering this shift.');
      });

      it('TC-SCRUM-73-02 says when someone else covered it first', () => {
        answer([asked]);
        openList();
        accept();
        accepted({ status: 409, code: 'already_filled' }, 409, 'Conflict');

        expect(button('Accept')).toBeUndefined();
        expect(note()).toBe('Someone else covered it first.');
      });

      it('TC-SCRUM-73-04 says why the member can no longer take it: unavailable, or on another shift', () => {
        answer([asked]);
        openList();
        accept();
        accepted({ status: 409, code: 'no_longer_eligible', reason: 'UNAVAILABLE' }, 409, 'Conflict');
        expect(note()).toBe('You can no longer take it: you are unavailable then.');
      });

      it('TC-SCRUM-73-05 says when the member is on another shift then', () => {
        answer([asked]);
        openList();
        accept();
        accepted({ status: 409, code: 'no_longer_eligible', reason: 'ON_DUTY' }, 409, 'Conflict');
        expect(note()).toBe('You can no longer take it: you are on another shift then.');
      });

      it('says when the shift has already started', () => {
        answer([asked]);
        openList();
        accept();
        accepted({ status: 409, code: 'closed' }, 409, 'Conflict');
        expect(note()).toBe('The shift has already started.');
      });

      it('keeps Accept when the answer is not one it knows, and says to try again', () => {
        answer([asked]);
        openList();
        accept();
        accepted({}, 503, 'Service Unavailable');

        expect(button('Accept').disabled).toBe(false);
        expect(note()).toBe('Could not accept. Try again.');
      });

      it('shows no Accept once the shift is covered', () => {
        answer([
          { ...notification({ id: 'n-10', type: 'COVER_FILLED', role: 'DRIVER', coverRequestId: 'c-1' }) },
          { ...asked, read: true },
        ]);
        openList();

        expect(button('Accept')).toBeUndefined();
        expect(note()).toBe('Already covered.');
      });
    });

    describe('a shift confirmation', () => {
      const asked = notification({
        id: 'n-20',
        type: 'SHIFT_CONFIRMATION_REQUESTED',
        slotId: 's-1',
        createdAt: '2026-11-25T20:00:00Z',
        startsAt: '2026-11-26T20:00:00Z',
        endsAt: '2026-11-27T08:00:00Z',
      });

      function press(text: string, decision: string, status = 202): void {
        button(text).click();
        fixture.detectChanges();
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/notifications/n-20/read').flush(null);
        const request = http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/slots/s-1/presence');
        expect(request.request.body).toEqual({ decision });
        request.flush(status === 202 ? {} : 'fail', { status, statusText: status === 202 ? 'Accepted' : 'Server Error' });
        fixture.detectChanges();
      }

      function note(): string | undefined {
        return document.querySelector('.panel .cover-note')?.textContent?.trim();
      }

      it("TC-SCRUM-70-01 asks 'Confirm your shift tomorrow at 20:00' with I'm coming and I can't come", () => {
        answer([asked]);
        openList();

        expect(document.querySelector('.panel .row-title')?.textContent?.trim()).toBe('Confirm your shift tomorrow at 20:00');
        expect(button("I'm coming")).toBeDefined();
        expect(button("I can't come")).toBeDefined();
      });

      it('keeps a coming answer when the list is loaded again, and does not ask again', () => {
        answer([{ ...asked, presenceStatus: 'COMING', read: true }]);
        openList();

        expect(button("I'm coming")).toBeUndefined();
        expect(button("I can't come")).toBeUndefined();
        expect(note()).toBe("Thanks, you're coming.");
      });

      it('TC-SCRUM-70-03 lets a member who is coming still press I can\'t come', () => {
        answer([asked]);
        openList();

        press("I'm coming", 'COMING');
        expect(note()).toBe("Thanks, you're coming.");
        expect(button("I'm coming")).toBeUndefined();
      });

      it("sends I can't come and says others are being asked", () => {
        answer([asked]);
        openList();

        press("I can't come", 'CANNOT_COME');
        expect(note()).toBe("Thanks, you can't come. Others are being asked to cover.");
      });

      it('keeps the buttons when the answer could not be sent', () => {
        answer([asked]);
        openList();

        press("I'm coming", 'COMING', 500);
        expect(note()).toBe('Could not send your answer. Try again.');
        expect(button("I'm coming").disabled).toBe(false);
      });

      it('TC-SCRUM-172-01 says the shift is no longer theirs when the API refuses (403)', () => {
        answer([asked]);
        openList();

        press("I can't come", 'CANNOT_COME', 403);
        expect(note()).toBe('This shift is no longer yours.');
        expect(button("I can't come")).toBeUndefined();
      });

      it("says 'today' when the question is sent on the shift's own day (an advance of 12 h)", () => {
        answer([]);
        expect(
          notificationCopy({ ...asked, createdAt: '2026-11-26T08:00:00Z' }).title,
        ).toBe('Confirm your shift today at 20:00');
      });
    });

    describe('a shift not confirmed in time (SCRUM-71)', () => {
      it('TC-SCRUM-71-02 tells the member the slot was opened', () => {
        answer([]);
        const copy = notificationCopy(
          notification({
            id: 'n-40',
            type: 'SHIFT_CONFIRMATION_EXPIRED',
            slotId: 's-1',
            startsAt: '2026-11-26T20:00:00Z',
            endsAt: '2026-11-27T08:00:00Z',
          }),
        );
        expect(copy.title).toBe('You did not confirm your shift');
        expect(copy.detail).toContain('The slot was opened for others to cover.');
      });

      it("TC-SCRUM-71-01 tells the supervisor the member can't come, or didn't confirm", () => {
        answer([]);
        const slot = { id: 'n-41', type: 'SLOT_OPENED' as const, role: 'DRIVER' as const, startsAt: '2026-11-26T20:00:00Z', endsAt: '2026-11-27T08:00:00Z' };
        expect(notificationCopy(notification({ ...slot, reason: 'CANNOT_COME' })).detail).toContain("The member can't come");
        expect(notificationCopy(notification({ ...slot, reason: 'NO_ANSWER' })).detail).toContain("The member didn't confirm");
      });
    });

    describe('a request to swap', () => {
      const asked = notification({
        id: 'n-30',
        type: 'SWAP_REQUESTED',
        role: 'DRIVER',
        counterpartRole: 'DRIVER',
        swapRequestId: 'swap-1',
        startsAt: '2026-12-05T20:00:00Z',
        endsAt: '2026-12-06T08:00:00Z',
        previousStartsAt: '2026-12-01T08:00:00Z',
        previousEndsAt: '2026-12-01T20:00:00Z',
      });

      function accept(): void {
        button('Accept').click();
        fixture.detectChanges();
      }

      function note(): string | undefined {
        return document.querySelector('.panel .cover-note')?.textContent?.trim();
      }

      it('TC-SCRUM-69-01 accepts from the bell and says the swap is done', () => {
        answer([asked]);
        openList();
        expect(document.querySelector('.panel .row-title')?.textContent?.trim()).toBe('Can you swap shifts?');

        accept();
        expect(button('Accept').disabled).toBe(true);
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/notifications/n-30/read').flush(null);
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-1/accept').flush({});
        fixture.detectChanges();

        expect(button('Accept')).toBeUndefined();
        expect(note()).toBe('Swap done.');
      });

      it('shows the reason when the swap can no longer be done', () => {
        answer([{ ...asked, read: true }]);
        openList();
        accept();
        http()
          .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-1/accept')
          .flush(
            { message: "This swap can't be done: the Saturday piquete would have no driver." },
            { status: 409, statusText: 'Conflict' },
          );
        fixture.detectChanges();

        expect(button('Accept')).toBeUndefined();
        expect(note()).toBe("This swap can't be done: the Saturday piquete would have no driver.");
      });

      describe('while both members are checked (SCRUM-187)', () => {
        const pending = { id: 'swap-1', status: 'PENDING', refusal: null };

        function acceptedAndChecking(): void {
          answer([{ ...asked, read: true }]);
          openList();
          accept();
          http()
            .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-1/accept')
            .flush(pending, { status: 202, statusText: 'Accepted' });
          fixture.detectChanges();
        }

        function read(swap: object | null, status = 200): void {
          vi.advanceTimersByTime(1000);
          http().expectOne('/api/v1/swaps/swap-1').flush(swap, { status, statusText: String(status) });
          fixture.detectChanges();
        }

        it('TC-SCRUM-187-02 says the swap is done only once it is applied, also after a read that failed', () => {
          acceptedAndChecking();
          expect(note()).toBe('Checking both shifts…');
          expect(button('Accept').disabled).toBe(true);

          read(null, 503);
          read(pending);
          expect(note()).toBe('Checking both shifts…');
          read({ ...pending, status: 'ACCEPTED' });

          expect(note()).toBe('Swap done.');
          expect(button('Accept')).toBeUndefined();
        });

        it('TC-SCRUM-74-01 says it waits for the supervisor, never that it is done, when the corps requires approval', () => {
          acceptedAndChecking();
          expect(note()).toBe('Checking both shifts…');
          read({ ...pending, status: 'AWAITING_APPROVAL' });

          expect(note()).toBe('Waiting for the supervisor.');
          expect(button('Accept')).toBeUndefined();
          vi.advanceTimersByTime(5000);
          fixture.detectChanges();
          http().expectNone('/api/v1/swaps/swap-1');
          expect(note()).toBe('Waiting for the supervisor.');
        });

        it('TC-SCRUM-187-01 shows why the swap is refused', () => {
          acceptedAndChecking();
          read({ ...pending, refusal: 'Unavailable then.' });

          expect(note()).toBe("This swap can't be done. Unavailable then.");
        });

        it('TC-SCRUM-187-07 stops at once when the check failed, and Accept stays', () => {
          acceptedAndChecking();
          read({ ...pending, checkFailed: true });

          expect(note()).toBe("We couldn't check this swap. Try again.");
          expect(button('Accept').disabled).toBe(false);
          vi.advanceTimersByTime(5000);
          http().expectNone('/api/v1/swaps/swap-1');

          accept();
          expect(note()).toBe('Checking both shifts…');
          http()
            .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-1/accept')
            .flush({ ...pending, status: 'ACCEPTED' });
          fixture.detectChanges();
          expect(note()).toBe('Swap done.');
        });

        it('says the check is pending when the worker takes too long, and Accept can be used again', () => {
          acceptedAndChecking();
          for (let second = 1; second < 20; second++) {
            read(pending);
          }
          vi.advanceTimersByTime(1000);
          http().match('/api/v1/swaps/swap-1');
          fixture.detectChanges();

          expect(note()).toBe('Check pending. Your shift will update when the check completes.');
          expect(button('Accept').disabled).toBe(false);
        });
      });

      it('says the swap cannot be done when the answer has no sentence', () => {
        answer([{ ...asked, id: 'n-31', read: true }]);
        openList();
        accept();
        http()
          .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-1/accept')
          .flush(null, { status: 409, statusText: 'Conflict' });
        fixture.detectChanges();

        expect(note()).toBe("This swap can't be done.");
      });
    });

    describe('supervisor approval (SCRUM-74)', () => {
      const swapApproval = notification({
        id: 'n-40',
        type: 'SWAP_APPROVAL_REQUESTED',
        role: 'DRIVER',
        counterpartRole: 'DRIVER',
        swapRequestId: 'swap-7',
        startsAt: '2026-12-05T20:00:00Z',
        endsAt: '2026-12-06T08:00:00Z',
        previousStartsAt: '2026-12-01T08:00:00Z',
        previousEndsAt: '2026-12-01T20:00:00Z',
        read: true,
      });
      const coverApproval = notification({
        id: 'n-41',
        type: 'COVER_APPROVAL_REQUESTED',
        role: 'DRIVER',
        coverRequestId: 'c-7',
        startsAt: '2026-12-05T20:00:00Z',
        endsAt: '2026-12-06T08:00:00Z',
        read: true,
      });

      function note(): string | undefined {
        return document.querySelector('.panel .cover-note')?.textContent?.trim();
      }

      it('TC-SCRUM-74-01 asks the supervisor to approve a swap, with who exchanges, and approves it in one tap', () => {
        answer([swapApproval]);
        openList();
        http().expectOne('/api/v1/swaps/swap-7').flush({ requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
        fixture.detectChanges();
        expect(document.querySelector('.panel .row-title')?.textContent?.trim()).toBe('Approve swap?');
        expect(document.querySelector('.panel .approval-who')?.textContent?.trim()).toBe(
          'Ana Silva and Rui Costa exchange these shifts.',
        );

        button('Approve').click();
        fixture.detectChanges();
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-7/approve').flush({});
        fixture.detectChanges();

        expect(button('Approve')).toBeUndefined();
        expect(note()).toBe('Approved.');
      });

      it('TC-SCRUM-74-02 rejects only with a reason, and sends it', () => {
        answer([swapApproval]);
        openList();
        http().expectOne('/api/v1/swaps/swap-7').flush({ requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
        fixture.detectChanges();

        button('Reject').click();
        fixture.detectChanges();
        const reason = document.querySelector<HTMLTextAreaElement>('.panel textarea.reject-reason')!;
        expect(document.querySelector(`label[for="${reason.id}"]`)?.textContent).toContain('Reason');
        // Sent empty: nothing goes to the server and the field says why
        document.querySelector<HTMLButtonElement>('.panel button.send-reject')!.click();
        fixture.detectChanges();
        expect(document.querySelector('.panel .reject-error')?.textContent?.trim()).toBe('Write a reason.');
        expect(reason.getAttribute('aria-invalid')).toBe('true');

        reason.value = 'Both are needed for the drill.';
        reason.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        document.querySelector<HTMLButtonElement>('.panel button.send-reject')!.click();
        fixture.detectChanges();
        const sent = http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-7/reject');
        expect(sent.request.body).toEqual({ reason: 'Both are needed for the drill.' });
        sent.flush({});
        fixture.detectChanges();

        expect(note()).toBe('Rejected.');
      });

      it('TC-SCRUM-74-04 asks to approve a cover, with who leaves and who comes in, and says when it no longer can be', () => {
        answer([coverApproval]);
        openList();
        http()
          .expectOne('/api/v1/cover-requests/c-7')
          .flush({ vacatedMemberName: 'Ana Silva', awaitingMemberId: 'm-rui', awaitingMemberName: 'Rui Costa' });
        fixture.detectChanges();
        expect(document.querySelector('.panel .row-title')?.textContent?.trim()).toBe('Approve cover?');
        expect(document.querySelector('.panel .approval-who')?.textContent?.trim()).toBe('Ana Silva leaves, Rui Costa comes in.');

        button('Approve').click();
        fixture.detectChanges();
        http()
          .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/cover-requests/c-7/approve')
          .flush({ code: 'no_longer_eligible', reason: 'ON_DUTY' }, { status: 409, statusText: 'Conflict' });
        fixture.detectChanges();

        expect(note()).toBe("Can't be approved: the member is no longer free then.");
        // The cover still waits: Reject stays, and names the member it is for
        expect(button('Approve')).toBeUndefined();
        button('Reject').click();
        fixture.detectChanges();
        const reason = document.querySelector<HTMLTextAreaElement>('.panel textarea.reject-reason')!;
        reason.value = 'Rui is no longer free.';
        reason.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        document.querySelector<HTMLButtonElement>('.panel button.send-reject')!.click();
        fixture.detectChanges();
        const sent = http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/cover-requests/c-7/reject');
        expect(sent.request.body).toEqual({ reason: 'Rui is no longer free.', memberId: 'm-rui' });
        sent.flush({});
        fixture.detectChanges();
        expect(note()).toBe('Rejected.');
      });

      it('keeps Reject when a swap can no longer be approved', () => {
        answer([swapApproval]);
        openList();
        http().expectOne('/api/v1/swaps/swap-7').flush({ requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
        fixture.detectChanges();

        button('Approve').click();
        fixture.detectChanges();
        http()
          .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-7/approve')
          .flush(
            { message: "This swap can't be approved: its eligibility check is no longer valid.", errors: [{ field: 'id', code: 'not_eligible' }] },
            { status: 409, statusText: 'Conflict' },
          );
        fixture.detectChanges();

        expect(note()).toBe("This swap can't be approved: its eligibility check is no longer valid.");
        expect(button('Approve')).toBeUndefined();
        expect(button('Reject')).toBeDefined();
      });

      it('names the member of each acceptance: after a rejection, the new one shows who accepted next', () => {
        const next = { ...coverApproval, id: 'n-44', createdAt: '2026-12-01T11:00:00Z' };
        answer([next, { ...coverApproval, createdAt: '2026-12-01T10:00:00Z' }]);
        openList();
        const reads = http().match('/api/v1/cover-requests/c-7');
        expect(reads.length).toBe(2);
        reads[0].flush({ vacatedMemberName: 'Ana Silva', awaitingMemberId: 'm-marta', awaitingMemberName: 'Marta Reis' });
        reads[1].flush({ vacatedMemberName: 'Ana Silva', awaitingMemberId: 'm-rui', awaitingMemberName: 'Rui Costa' });
        fixture.detectChanges();

        const who = [...document.querySelectorAll('.panel .approval-who')].map((each) => each.textContent?.trim());
        expect(who).toEqual(['Ana Silva leaves, Marta Reis comes in.', 'Ana Silva leaves, Rui Costa comes in.']);
        expect(document.querySelectorAll('.panel button.approve').length).toBe(1);
      });

      it('offers no Approve once the swap was applied by another supervisor', () => {
        answer([swapApproval, notification({ id: 'n-42', type: 'SWAP_APPLIED', swapRequestId: 'swap-7', read: true })]);
        openList();
        http().expectOne('/api/v1/swaps/swap-7').flush({ requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
        fixture.detectChanges();

        expect(button('Approve')).toBeUndefined();
      });

      it('tells the member who accepted a cover that it waits for the supervisor (202)', () => {
        answer([
          notification({
            id: 'n-43',
            type: 'COVER_REQUESTED',
            role: 'DRIVER',
            coverRequestId: 'c-8',
            startsAt: '2026-12-05T20:00:00Z',
            endsAt: '2026-12-06T08:00:00Z',
            read: true,
          }),
        ]);
        openList();
        button('Accept').click();
        fixture.detectChanges();
        http()
          .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/cover-requests/c-8/accept')
          .flush({ status: 'AWAITING_APPROVAL' }, { status: 202, statusText: 'Accepted' });
        fixture.detectChanges();

        expect(note()).toBe('Waiting for the supervisor.');
      });

      it('tells a member whose answer was rejected why Accept no longer works', () => {
        answer([]);
        expect(coverAnswer(409, { code: 'no_longer_eligible', reason: 'REJECTED' })).toEqual({
          note: 'The supervisor rejected your answer, so you can no longer take it.',
          done: true,
        });
      });

      it('shows the member the rejection and its reason', () => {
        answer([]);
        expect(
          notificationCopy(
            notification({
              type: 'COVER_REJECTED',
              role: 'DRIVER',
              startsAt: '2026-12-05T20:00:00Z',
              endsAt: '2026-12-06T08:00:00Z',
              note: 'You are on leave that night.',
            }),
          ),
        ).toEqual({
          title: 'Cover rejected',
          detail: 'Driver, Sat 5 Dec, 20:00 – 08:00 (next day). Rejected: You are on leave that night.',
        });
      });
    });
  });
});
