import { onTestFinished } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { mondayOfIsoWeek } from '../schedule/iso-week';
import { RosterChanges } from '../schedule/roster-changes';
import { http, signInAs, testProviders, users } from '../testing/test-support';
import { chooseLanguage } from '../shared/language';
import { NotificationBell } from './notification-bell';
import { coverAnswer, decisionAnswer, groupNotifications, notificationAge, notificationCopy, notificationLook } from './notification-text';
import { AppNotification, NOTIFICATIONS_EVERY_MS, NotificationService } from './notification.service';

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

    it.each(['EXTRA_HOURS_REJECTED', 'EXTRA_HOURS_REJECTED_AGAIN'] as const)(
      'TC-SCRUM-182-31 a reason that ends a sentence gets no second full stop (%s)',
      (type) => {
        const detail = (note: string) =>
          notificationCopy(
            notification({ type, note, extraHoursId: 'x-1', startsAt: '2026-12-08T21:00:00Z', endsAt: '2026-12-08T23:00:00Z' }),
          ).detail;
        expect(detail('Already counted. ')).toMatch(/Rejected: Already counted\. (Open|This)/);
        expect(detail('Which shift?')).toMatch(/Rejected: Which shift\? (Open|This)/);
        expect(detail('Already counted')).toMatch(/Rejected: Already counted\. (Open|This)/);
      },
    );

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

    it('TC-SCRUM-72-06 TC-SCRUM-182-32 tells the supervisor a place opened, and why nobody covers it yet', () => {
      const slot = { role: 'CREW_CHIEF' as const, startsAt: '2026-12-05T20:00:00Z', endsAt: '2026-12-06T08:00:00Z' };
      expect(notificationCopy(notification({ type: 'SLOT_OPENED', reason: 'CANNOT_COME', ...slot }))).toEqual({
        title: 'A place is open',
        detail: "Crew chief, Sat 5 Dec, 20:00 – 08:00 (next day). The member can't come. Escala started looking for someone to cover it.",
      });
      expect(notificationCopy(notification({ type: 'SLOT_OPENED', reason: 'NO_ANSWER', ...slot }))).toEqual({
        title: 'A place is open',
        detail: "Crew chief, Sat 5 Dec, 20:00 – 08:00 (next day). The member didn't confirm. Escala started looking for someone to cover it.",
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
          'You give: Driver, Tue 1 Dec, 08:00 – 20:00. You take: Driver, Sat 5 Dec, 20:00 – 08:00 (next day).',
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

    it('TC-SCRUM-219-07 a swap that the rules refused is not called declined, and says the note of the API', () => {
      const refused = {
        type: 'SWAP_DECLINED',
        role: 'DRIVER',
        counterpartRole: 'DRIVER',
        swapRequestId: 'swap-1',
        startsAt: '2026-12-05T20:00:00Z',
        endsAt: '2026-12-06T08:00:00Z',
        previousStartsAt: '2026-12-01T08:00:00Z',
        previousEndsAt: '2026-12-01T20:00:00Z',
      } as const;
      const shifts = 'Yours: Driver, Sat 5 Dec, 20:00 – 08:00 (next day). Theirs: Driver, Tue 1 Dec, 08:00 – 20:00.';
      const note = "This swap can't be done: one of you can't take the other's shift.";
      expect(notificationCopy(notification({ ...refused, note }))).toEqual({
        title: "Swap can't be done",
        detail: `${shifts} ${note}`,
      });
      // The colleague said no: as before
      for (const none of [undefined, null]) {
        expect(notificationCopy(notification({ ...refused, note: none }))).toEqual({ title: 'Swap declined', detail: shifts });
      }
    });

    it('TC-SCRUM-206-10 a swap that ended because a shift changed was not rejected; one that the supervisor rejected was', () => {
      const swap = {
        type: 'SWAP_REJECTED' as const,
        role: 'DRIVER' as const,
        counterpartRole: 'DRIVER' as const,
        startsAt: '2026-12-05T20:00:00Z',
        endsAt: '2026-12-06T08:00:00Z',
        previousStartsAt: '2026-12-01T08:00:00Z',
        previousEndsAt: '2026-12-01T20:00:00Z',
      };
      const shifts = 'Driver, Sat 5 Dec, 20:00 – 08:00 (next day) and Driver, Tue 1 Dec, 08:00 – 20:00.';
      const note = 'One of the two shifts changed, so the swap did not go ahead.';
      expect(notificationCopy(notification({ ...swap, reason: 'SHIFT_CHANGED', note }))).toEqual({
        title: "Swap can't be done",
        detail: `${shifts} ${note}`,
      });
      expect(notificationCopy(notification({ ...swap, reason: 'SHIFT_CHANGED' })).detail).toBe(`${shifts} ${note}`);
      expect(notificationCopy(notification({ ...swap, note: 'Both are needed.' }))).toEqual({
        title: 'Swap rejected',
        detail: `${shifts} Rejected: Both are needed.`,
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
      ).toEqual({ title: 'Shift covered', detail: 'Driver, Sat 5 Dec, 20:00 – 08:00 (next day).' });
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
    it('TC-SCRUM-184-04 puts those that need an answer first, then the others, each newest first', () => {
      const { toAnswer, earlier } = groupNotifications(
        [
          notification({ id: 'asked-before', type: 'SWAP_REQUESTED', createdAt: '2026-11-20T10:00:00Z', read: true }),
          notification({ id: 'told', createdAt: '2026-11-24T10:00:00Z' }),
          notification({ id: 'asked', type: 'SWAP_REQUESTED', createdAt: '2026-11-23T10:00:00Z' }),
          notification({ id: 'told-before', createdAt: '2026-11-19T10:00:00Z', read: true }),
        ],
        (each) => each.type === 'SWAP_REQUESTED',
      );
      expect(toAnswer.map((each) => each.id)).toEqual(['asked', 'asked-before']);
      expect(earlier.map((each) => each.id)).toEqual(['told', 'told-before']);
    });

    it('has empty groups when there are none', () => {
      expect(groupNotifications([], () => true)).toEqual({ toAnswer: [], earlier: [] });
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

    // The question before "I can't come" (SCRUM-184): the shift it names, then yes
    function confirmCannotCome() {
      document.querySelector<HTMLButtonElement>('app-cannot-come-dialog .dialog-destructive')!.click();
      vi.advanceTimersByTime(500); // It fades out
      TestBed.tick();
    }

    // Every answer GET /api/v1/swaps/{id} gives while the list is open
    function swapNow(status: string, change: object = {}) {
      http().expectOne({ method: 'GET', url: '/api/v1/swaps/swap-1' }).flush({ status, requesterName: 'Rui Costa', colleagueName: 'Synthetic Member', ...change });
      fixture.detectChanges();
    }

    function groupOf(title: string): string | undefined {
      const row = rows().find((each) => each.querySelector('.row-title')?.textContent === title);
      return row?.closest('ul')?.previousElementSibling?.textContent ?? undefined;
    }

    function button(text: string): HTMLButtonElement {
      return Array.from(document.querySelectorAll<HTMLButtonElement>('.panel button')).find(
        (each) => each.textContent?.trim() === text,
      )!;
    }

    // While its answer comes, a button can't be used but keeps the focus (SCRUM-189): aria-disabled, not disabled
    function isOff(each: HTMLButtonElement): boolean {
      return each.getAttribute('aria-disabled') === 'true';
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

    it('TC-SCRUM-189-15 has in its name the number that is seen: "9" with nine unread, "9+" with ten (WCAG 2.5.3)', () => {
      const unread = (count: number) => Array.from({ length: count }, (_, index) => notification({ id: `n-${index}` }));
      answer(unread(9));
      expect(bell().getAttribute('aria-label')).toBe('Notifications, 9 unread');

      vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
      answer(unread(10));
      expect(bell().getAttribute('aria-label')).toBe('Notifications, 9+ unread');
    });

    it('opens the list without marking anything read, all under "Earlier" when none needs an answer', () => {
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
      expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual(['Earlier']);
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
      expect(go).toHaveBeenCalledWith('/extra-hours', { replaceUrl: false });
      expect(panel()).toBeNull();
    });

    describe('the week it is about (SCRUM-221)', () => {
      function openFrom(address: string, each: Partial<AppNotification>) {
        const router = TestBed.inject(Router);
        vi.spyOn(router, 'url', 'get').mockReturnValue(address);
        const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
        const changed = vi.fn();
        TestBed.inject(RosterChanges).changed.subscribe(changed);
        answer([notification({ id: 'n-1', ...each })]);
        openList();
        rows()[0].click();
        fixture.detectChanges();
        return { go, changed };
      }

      it.each(['WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT', 'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED'] as const)(
        'TC-SCRUM-221-01 %s opens its week in My Shifts, with the list closed, and is marked read',
        (type) => {
          const { go, changed } = openFrom('/?view=week', { type, week: '2027-W01' });
          http().expectOne({ method: 'POST', url: '/api/v1/notifications/n-1/read' }).flush(null);
          expect(go).toHaveBeenCalledExactlyOnceWith('/?week=2027-W01', { replaceUrl: false });
          expect(panel()).toBeNull();
          expect(changed).not.toHaveBeenCalled(); // Another week is loaded as it opens
        },
      );

      it('TC-SCRUM-221-03 of the week on the screen, that week is loaded again: it may be from before the notification', () => {
        const { go, changed } = openFrom('/', { week: '2026-W48', read: true });
        expect(go).toHaveBeenCalledExactlyOnceWith('/', { replaceUrl: false });
        expect(changed).toHaveBeenCalledOnce();
      });

      it.each(['', '2026-W54', 'next'])('TC-SCRUM-221-02 with "%s" for a week, it is only marked read', (week) => {
        const { go } = openFrom('/', { type: 'ADDED_TO_SHIFT', week });
        http().expectOne({ method: 'POST', url: '/api/v1/notifications/n-1/read' }).flush(null);
        expect(go).not.toHaveBeenCalled();
        expect(panel()).not.toBeNull();
      });
    });

    it('leaves out "Mark all as read" when nothing is unread', () => {
      answer([notification({ read: true })]);
      openList();
      expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual(['Earlier']);
      expect(button('Mark all as read')).toBeUndefined();
    });

    it('marks one read when it is opened, and keeps the list open when it opens no page', () => {
      const covered = { type: 'COVER_FILLED', coverRequestId: 'c-1' } as const;
      answer([notification({ id: 'n-1', ...covered }), notification({ id: 'n-2', createdAt: '2026-11-25T14:00:00Z' })]);
      openList();

      rows()[0].click();
      fixture.detectChanges();
      http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/notifications/n-1/read').flush(null);
      fixture.detectChanges();

      expect(bell().getAttribute('aria-label')).toBe('Notifications, 1 unread');
      expect(rows()[0].classList).not.toContain('row--unread');
      expect(rows()[0].querySelector('.dot')).toBeNull();
      expect(panel()).not.toBeNull();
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
      expect(document.querySelector('.mat-mdc-snack-bar-container')?.textContent).toContain("Couldn't update notifications. Try again.");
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

    it('TC-SCRUM-184-09a: opened again right after Escape, before the page is drawn, the list shows', () => {
      answer([notification({})]);
      openList();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      openList();
      expect(panel()).not.toBeNull();
      expect(bell().getAttribute('aria-expanded')).toBe('true');
    });

    describe('on a phone (SCRUM-184)', () => {
      let entries: number; // What the list adds to the browser's history

      beforeEach(() => {
        entries = 0;
        vi.stubGlobal('matchMedia', () => ({ matches: true }));
        vi.spyOn(history, 'pushState').mockImplementation(() => void entries++);
        // The browser leaves an entry later, as a real one does
        vi.spyOn(history, 'go').mockImplementation((by = 0) => void setTimeout(() => goBack(-by), 5));
        answer([
          notification({
            type: 'SHIFT_CONFIRMATION_REQUESTED',
            slotId: 's-1',
            startsAt: '2026-11-26T20:00:00Z',
            endsAt: '2026-11-27T08:00:00Z',
          }),
        ]);
      });

      afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
      });

      function goBack(steps = 1) {
        entries -= steps;
        window.dispatchEvent(new PopStateEvent('popstate'));
        fixture.detectChanges();
      }

      it('TC-SCRUM-184-04i: Back closes the list and stays on the page', () => {
        openList();
        expect(panel()?.classList).toContain('panel--screen');
        expect(entries).toBe(1);
        goBack();
        expect(panel()).toBeNull();
        expect(entries).toBe(0);
        expect(document.activeElement).toBe(bell());
      });

      it('TC-SCRUM-184-04j: closed another way, it leaves nothing for Back to do', () => {
        openList();
        document.querySelector<HTMLButtonElement>('.panel button[aria-label="Close notifications"]')!.click();
        vi.advanceTimersByTime(10);
        fixture.detectChanges();
        expect(panel()).toBeNull();
        expect(entries).toBe(0);
      });

      it('TC-SCRUM-184-04k: over the list, Back closes the question and sends nothing; the next one closes the list', () => {
        openList();
        for (const close of [goBack, () => document.querySelector<HTMLButtonElement>('app-cannot-come-dialog .dialog-secondary')!.click()]) {
          button("I can't come").click();
          TestBed.tick();
          expect(entries).toBe(2);
          close();
          vi.advanceTimersByTime(500);
          TestBed.tick();
          expect(document.querySelector('app-cannot-come-dialog')).toBeNull();
          expect(panel()).not.toBeNull();
          expect(entries).toBe(1);
        }
        http().expectNone((request) => request.method === 'POST');
        goBack();
        expect(panel()).toBeNull();
        expect(entries).toBe(0);
      });

      it('TC-SCRUM-84-01: extra hours open in the place of the list, which leaves no step to take the page back', () => {
        const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
        vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
        answer([notification({ type: 'EXTRA_HOURS_APPROVED', extraHoursId: 'x-1', read: true })]);
        openList();
        rows()[0].click();
        vi.advanceTimersByTime(10);
        fixture.detectChanges();
        expect(panel()).toBeNull();
        expect(go).toHaveBeenCalledExactlyOnceWith('/extra-hours', { replaceUrl: true });
        expect(history.go).not.toHaveBeenCalled();
      });

      it('TC-SCRUM-221-01: a week opens in the place of the list, and Back then leaves the week', () => {
        const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
        vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
        answer([notification({ week: '2027-W01', read: true })]);
        openList();
        rows()[0].click();
        vi.advanceTimersByTime(10);
        fixture.detectChanges();
        expect(panel()).toBeNull();
        expect(go).toHaveBeenCalledExactlyOnceWith('/?week=2027-W01', { replaceUrl: true });
        expect(history.go).not.toHaveBeenCalled();
      });

      it('TC-SCRUM-184-09b: opened again right after Escape, the list shows, and Back closes it once', () => {
        openList();
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
        openList();
        vi.advanceTimersByTime(10); // The entry of the first one is left only now
        fixture.detectChanges();
        expect(panel()).not.toBeNull();
        expect(entries).toBe(1);
        goBack();
        expect(panel()).toBeNull();
        expect(entries).toBe(0);
      });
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

    describe('clearing them (SCRUM-228)', () => {
      const CLEARED_AT = '2026-11-25T15:00:00.123456Z';
      const NO_NETWORK = 'There is no network. Check it, then try again.';
      const told = (id: string, title: 'published' | 'covered', change: Partial<AppNotification> = {}) =>
        notification({
          id,
          needsAnswer: false,
          ...(title === 'covered' ? { type: 'COVER_FILLED', coverRequestId: `c-${id}` } : {}),
          ...change,
        });
      const newest = told('newest', 'published', { createdAt: '2026-11-25T14:59:00.123457Z' });
      const middle = told('middle', 'covered', { createdAt: '2026-11-25T14:59:00.123456Z' });
      const oldest = told('oldest', 'published', { createdAt: '2026-11-25T14:00:00Z', read: true });
      const cover = notification({
        id: 'cover',
        type: 'COVER_REQUESTED',
        coverRequestId: 'c-1',
        startsAt: '2026-12-05T20:00:00Z',
        endsAt: '2026-12-06T08:00:00Z',
        needsAnswer: true,
      });

      const ids = () => rows().map((each) => each.dataset['notification']);
      const clearOf = (id: string) =>
        document.querySelector(`[data-notification="${id}"]`)?.closest('li')?.querySelector<HTMLButtonElement>('.clear') ?? null;
      const message = () => document.querySelector('.cleared output')?.textContent;
      const focused = () => document.activeElement as HTMLElement;

      // Each press a second after the one before: one right after a "Clear" is for the row that left
      let clock = 0;
      function press(target: HTMLElement, after = 1000) {
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });
        Object.defineProperty(click, 'timeStamp', { value: (clock += after) });
        target.focus();
        target.dispatchEvent(click);
        fixture.detectChanges();
      }

      const post = (path: string) => http().expectOne({ method: 'POST', url: `/api/v1/notifications/${path}` });

      /** The API clears it, and the list is asked for again. */
      function clears(path: string, left: AppNotification[]) {
        post(path).flush({ clearedAt: CLEARED_AT });
        fixture.detectChanges();
        vi.advanceTimersByTime(0);
        answer(left);
      }

      function noNetwork(path: string) {
        post(path).error(new ProgressEvent('error'));
        fixture.detectChanges();
        vi.advanceTimersByTime(0);
      }

      it('TC-SCRUM-228-09 (AC1) "Clear" takes one off the list at once, the others stay, and it is not marked read', () => {
        answer([newest, middle, oldest]);
        openList();
        press(clearOf('middle')!);
        expect(ids()).toEqual(['newest', 'oldest']); // Before the API answers
        expect(bell().getAttribute('aria-label')).toBe('Notifications, 1 unread');

        clears('middle/clear', [newest, oldest]); // No other request: http().verify() after each test
        expect(ids()).toEqual(['newest', 'oldest']);
        expect(message()).toBe('Notification cleared.');
      });

      it('TC-SCRUM-199-04 what came of "Clear" changes with the language', () => {
        onTestFinished(() => chooseLanguage('en'));
        chooseLanguage('pt');
        answer([newest, middle, oldest]);
        openList();
        expect(clearOf('middle')!.getAttribute('aria-label')).toMatch(/^Limpar Turno coberto, /);
        press(clearOf('middle')!);
        expect(message()).toBe('A limpar…');
        clears('middle/clear', [newest, oldest]);
        expect(message()).toBe('Notificação limpa.');
        expect(button('Anular')).toBeDefined();

        press(button('Limpar todas'));
        noNetwork('clear');
        answer([newest, oldest]);
        expect(message()).toBe('Não foi possível limpar as notificações. Não há rede. Verificar a ligação e tentar de novo.');
        chooseLanguage('en');
        fixture.detectChanges();
        expect(message()).toBe(`Could not clear the notifications. ${NO_NETWORK}`);
      });

      it('TC-SCRUM-228-09 the name of the button says which one, and a check that began before does not bring it back', () => {
        answer([newest, middle]);
        openList();
        expect(clearOf('middle')!.getAttribute('aria-label')).toMatch(/^Clear .+, Just now$|^Clear .+, \d+ minutes? ago$/);

        vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
        const before = http().expectOne('/api/v1/notifications');
        press(clearOf('middle')!);
        before.flush([newest, middle]);
        fixture.detectChanges();
        expect(ids()).toEqual(['newest']);

        vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
        const late = http().expectOne('/api/v1/notifications');
        post('middle/clear').flush({ clearedAt: CLEARED_AT });
        expect(late.cancelled).toBe(true);
        vi.advanceTimersByTime(0);
        answer([newest]);
        expect(ids()).toEqual(['newest']);
      });

      it('TC-SCRUM-228-10 (AC2) "Clear all" empties "Earlier", and the number on the bell is right', () => {
        answer([newest, cover, middle, oldest]);
        expect(bell().getAttribute('aria-label')).toBe('Notifications, 3 unread');
        openList();
        press(button('Clear all'));
        expect(ids()).toEqual(['cover']);
        expect(bell().getAttribute('aria-label')).toBe('Notifications, 1 unread');

        clears('clear', [cover]);
        expect(ids()).toEqual(['cover']);
        expect(message()).toBe('Notifications cleared.');
        expect(button('Clear all')).toBeUndefined();
      });

      it('TC-SCRUM-228-11 (AC3) one that needs an answer has no "Clear", and "Clear all" leaves it there', () => {
        answer([cover, newest]);
        openList();
        expect(clearOf('cover')).toBeNull();
        expect(clearOf('newest')).not.toBeNull();
        expect(document.querySelector('.clear-all')!.parentElement!.textContent).toContain('Earlier');
        press(button('Clear all'));
        clears('clear', [cover]);
        expect(ids()).toEqual(['cover']);
      });

      it('TC-SCRUM-228-11 (AC3) when the API says that it needs an answer after all, it stays, with the reason', () => {
        answer([newest, oldest]);
        openList();
        press(clearOf('newest')!);
        post('newest/clear').flush(
          { code: 'needs_answer', message: 'This notification needs your answer first.' },
          { status: 409, statusText: 'Conflict' },
        );
        fixture.detectChanges();
        expect(ids()).toEqual(['newest', 'oldest']);
        expect(message()).toBe('This notification needs your answer first.');
        vi.advanceTimersByTime(0);
        answer([{ ...newest, needsAnswer: true }, oldest]);
        expect(clearOf('newest')).toBeNull();
        expect(button('Undo')).toBeUndefined();
      });

      it('TC-SCRUM-228-12 (AC4) "Clear all" is up to the newest one here, to the microsecond, and one that arrives stays', () => {
        answer([newest, middle]);
        openList();
        press(button('Clear all'));
        const request = post('clear');
        expect(request.request.body).toEqual({ upTo: '2026-11-25T14:59:00.123457Z' });

        // It arrives while the API clears the others
        const arrived = told('arrived', 'published', { createdAt: '2026-11-25T14:59:00.123458Z' });
        vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
        answer([arrived, newest, middle]);
        expect(ids()).toEqual(['arrived']);
        request.flush({ clearedAt: CLEARED_AT });
        vi.advanceTimersByTime(0);
        answer([arrived]);
        expect(ids()).toEqual(['arrived']);
      });

      it('TC-SCRUM-228-13 (AC5) "Undo" sends the moment as it came, and they are back in the same order, unread as they were', () => {
        answer([newest, middle, oldest]);
        openList();
        press(button('Clear all'));
        expect(button('Undo')).toBeUndefined(); // Nothing to undo yet
        clears('clear', []);

        press(button('Undo'));
        expect(isOff(button('Undo'))).toBe(true);
        const undo = post('clear/undo');
        expect(undo.request.body).toEqual({ clearedAt: CLEARED_AT });
        undo.flush(null, { status: 204, statusText: 'No Content' });
        answer([newest, middle, oldest]);
        TestBed.tick();
        expect(ids()).toEqual(['newest', 'middle', 'oldest']);
        expect(rows().map((each) => each.classList.contains('row--unread'))).toEqual([true, true, false]);
        expect(bell().getAttribute('aria-label')).toBe('Notifications, 2 unread');
        expect(message()).toBe('Back on your list.');
        expect(button('Undo')).toBeUndefined();
        expect(focused().textContent).toBe('Notifications');
      });

      it('TC-SCRUM-228-13 (AC5) "Undo" without network says why and can be pressed again, and is of the last one cleared', () => {
        answer([newest, middle, oldest]);
        openList();
        press(clearOf('newest')!);
        press(clearOf('middle')!);
        post('middle/clear').flush({ clearedAt: CLEARED_AT });
        vi.advanceTimersByTime(0);
        answer([newest, oldest]); // The first one is still on its way
        expect(ids()).toEqual(['oldest']);
        clears('newest/clear', [oldest]);

        press(button('Undo'));
        post('clear/undo').error(new ProgressEvent('error'));
        fixture.detectChanges();
        expect(message()).toBe(`Could not undo it. ${NO_NETWORK}`);
        expect(ids()).toEqual(['oldest']);

        press(button('Undo'));
        post('clear/undo').flush(null, { status: 204, statusText: 'No Content' });
        answer([middle, oldest]);
        TestBed.tick();
        expect(focused().dataset['notification']).toBe('middle');
      });

      it('TC-SCRUM-228-13 "Undo" stays while the list is open, and not for the next time', () => {
        answer([newest, oldest]);
        openList();
        press(clearOf('newest')!);
        clears('newest/clear', [oldest]);
        for (let minutes = 0; minutes < 10; minutes++) {
          vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
          answer([oldest]);
        }
        expect(button('Undo')).toBeDefined();
        openList();
        openList();
        expect(button('Undo')).toBeUndefined();
        expect(message()).toBe('');
      });

      it.each([
        ['one', () => clearOf('newest')!, 'newest/clear', 'Could not clear the notification.'],
        ['all', () => button('Clear all'), 'clear', 'Could not clear the notifications.'],
      ] as const)('TC-SCRUM-228-06 (AC6) without network, %s goes back to the list in its place, and the app says why', (_, target, path, text) => {
        answer([newest, oldest]);
        openList();
        press(target());
        expect(ids()).not.toContain('newest');
        noNetwork(path);
        http().expectOne('/api/v1/notifications').error(new ProgressEvent('error'));
        fixture.detectChanges();
        expect(ids()).toEqual(['newest', 'oldest']);
        expect(message()).toBe(`${text} ${NO_NETWORK}`);
        expect(bell().getAttribute('aria-label')).toBe('Notifications, 1 unread');
        expect(button('Undo')).toBeUndefined();
      });

      it('TC-SCRUM-228-15 (AC8) with the last one cleared it says "You\'re all caught up", with "Undo" still there', () => {
        answer([newest]);
        openList();
        press(clearOf('newest')!);
        clears('newest/clear', []);
        TestBed.tick();
        expect(panel()!.textContent).toContain("You're all caught up");
        expect(bell().getAttribute('aria-label')).toBe('Notifications');
        expect(focused().textContent).toBe('Notifications');
        expect(button('Undo')).toBeDefined();
      });

      it('TC-SCRUM-228-16 the focus goes to the next one, from the last to the one before, and after "Clear all" to the title', () => {
        answer([newest, middle, oldest, cover]);
        openList();
        press(clearOf('newest')!);
        TestBed.tick();
        expect(focused().dataset['notification']).toBe('middle');
        clears('newest/clear', [middle, oldest, cover]);

        press(clearOf('oldest')!);
        TestBed.tick();
        expect(focused().dataset['notification']).toBe('middle');
        clears('oldest/clear', [middle, cover]);

        press(button('Clear all'));
        TestBed.tick();
        expect(focused().textContent).toBe('Notifications');
        clears('clear', [cover]);
        expect(focused().textContent).toBe('Notifications');
      });

      it('TC-SCRUM-228-17 a second press right after, or Enter held down, does nothing to the one that took its place', () => {
        const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
        answer([newest, middle, oldest]);
        openList();
        press(clearOf('newest')!);
        press(clearOf('middle')!, 200);
        press(rows()[0], 200);
        expect(ids()).toEqual(['middle', 'oldest']);
        clears('newest/clear', [middle, oldest]);
        expect(go).not.toHaveBeenCalled();

        const held = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
        rows()[0].dispatchEvent(held);
        expect(held.defaultPrevented).toBe(true);
      });

      it('TC-SCRUM-228-18 with an API that does not say it yet, nothing can be cleared and the rest is as before', () => {
        answer([{ ...newest, needsAnswer: undefined }, { ...cover, needsAnswer: undefined }]);
        openList();
        expect(document.querySelector('.clear, .clear-all')).toBeNull();
        expect(button('Yes, I can')).toBeDefined();
      });

      it('TC-SCRUM-228-19 a request to cover that ended is not asked again once "covered" was cleared, also after it is read', () => {
        const ended = { ...cover, needsAnswer: false };
        answer([ended]);
        openList();
        expect(button('Yes, I can')).toBeUndefined();
        expect(panel()!.textContent).toContain('This cover is no longer open.');
        expect(clearOf('cover')).not.toBeNull();

        press(rows()[0]);
        post('cover/read').flush(null);
        vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
        answer([{ ...ended, read: true }]);
        expect(button('Yes, I can')).toBeUndefined();
      });

      it.each([
        ['covered', { type: 'COVER_FILLED' }],
        ['rejected', { type: 'COVER_REJECTED', note: 'You were on the last three nights' }],
      ] as const)('TC-SCRUM-228-19 clearing "%s" does not offer again the request it is about, read before that', (_, change) => {
        const read = { ...cover, read: true, needsAnswer: false };
        answer([notification({ id: 'told', needsAnswer: false, coverRequestId: 'c-1', ...change }), read]);
        openList();
        expect(button('Yes, I can')).toBeUndefined();
        press(clearOf('told')!);
        clears('told/clear', [read]);
        expect(ids()).toEqual(['cover']);
        expect(button('Yes, I can')).toBeUndefined();
        expect(panel()!.textContent).toContain('This cover is no longer open.');
      });

      it('TC-SCRUM-228-19 a request to cover answered "Not this time" keeps "Yes, I can", and can be cleared when it is under "Earlier"', () => {
        answer([cover]);
        openList();
        button('Not this time').click();
        fixture.detectChanges();
        post('cover/read').flush(null);
        expect(clearOf('cover')).toBeNull(); // It stays where it was tapped
        openList();
        openList();
        expect(button('Yes, I can')).toBeDefined();
        expect(clearOf('cover')).not.toBeNull();
      });
    });

    describe('what needs an answer (SCRUM-184)', () => {
      const shift = { startsAt: '2026-12-05T20:00:00Z', endsAt: '2026-12-06T08:00:00Z', role: 'DRIVER' as const };
      const other = { previousStartsAt: '2026-12-01T08:00:00Z', previousEndsAt: '2026-12-01T20:00:00Z' };
      const presence = notification({ id: 'presence', type: 'SHIFT_CONFIRMATION_REQUESTED', slotId: 's-1', ...shift });
      const cover = notification({ id: 'cover', type: 'COVER_REQUESTED', coverRequestId: 'c-1', ...shift });
      const swap = notification({
        id: 'swap',
        type: 'SWAP_REQUESTED',
        swapRequestId: 'swap-1',
        counterpartRole: 'DRIVER',
        ...shift,
        ...other,
        read: true,
      });
      const published = notification({ id: 'published', createdAt: '2026-11-25T14:59:00Z' });

      function noteOf(id: string): string | undefined {
        return document.querySelector(`[data-notification="${id}"]`)?.closest('li')?.querySelector('.cover-note')?.textContent ?? undefined;
      }

      function answersOf(id: string): (string | undefined)[] {
        const answers = document.querySelector(`[data-notification="${id}"]`)?.closest('li')?.querySelectorAll('.cover button');
        return Array.from(answers ?? [], (each) => each.textContent?.trim());
      }

      function read(id: string) {
        http().expectOne({ method: 'POST', url: `/api/v1/notifications/${id}/read` }).flush(null);
      }

      it('TC-SCRUM-184-04a: they come first, each with its two answers, and a newer one that is only told is under "Earlier"', () => {
        answer([published, presence, cover, swap]);
        openList();
        swapNow('PENDING');

        expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual([
          'Need your answer',
          'Earlier',
        ]);
        expect(answersOf('presence')).toEqual(["I'm coming", "I can't come"]);
        expect(answersOf('cover')).toEqual(['Yes, I can', 'Not this time']);
        expect(answersOf('swap')).toEqual(['Accept', 'Decline']);
        expect(groupOf('Can you cover a shift?')).toBe('Need your answer');
        expect(groupOf('Swap with Rui Costa?')).toBe('Need your answer');
        expect(groupOf('Schedule published')).toBe('Earlier');
        expect(answersOf('published')).toEqual([]);
      });

      it('TC-SCRUM-184-04b: "Not this time" only marks the request read, and says that they can still say yes', () => {
        answer([cover]);
        openList();
        button('Not this time').click();
        fixture.detectChanges();
        read('cover');
        http().expectNone((request) => request.url.includes('cover-requests'));

        expect(noteOf('cover')).toBe('You can still say yes until someone else does.');
        expect(answersOf('cover')).toEqual(['Yes, I can']);
        expect(groupOf('Can you cover a shift?')).toBe('Need your answer'); // It stays where it was tapped
        expect((document.activeElement as HTMLElement).dataset['notification']).toBe('cover');

        // Opened again, it no longer comes first, and can still be accepted
        openList();
        openList();
        expect(groupOf('Can you cover a shift?')).toBe('Earlier');
        button('Yes, I can').click();
        http().expectOne({ method: 'POST', url: '/api/v1/cover-requests/c-1/accept' }).flush({});
        fixture.detectChanges();
        expect(noteOf('cover')).toBe('You are covering this shift.');
      });

      it('TC-SCRUM-184-04c: "Decline" says no to the swap, and what came of it', () => {
        answer([swap]);
        openList();
        swapNow('PENDING');
        button('Decline').click();
        http()
          .expectOne({ method: 'POST', url: '/api/v1/swaps/swap-1/decline' })
          .flush(null, { status: 503, statusText: 'Service Unavailable' });
        fixture.detectChanges();
        expect(noteOf('swap')).toBe('Could not send. Try again.');
        expect(answersOf('swap')).toEqual(['Accept', 'Decline']);

        button('Decline').click();
        http().expectOne({ method: 'POST', url: '/api/v1/swaps/swap-1/decline' }).flush({ status: 'DECLINED' });
        fixture.detectChanges();
        expect(noteOf('swap')).toBe('You declined this swap.');
        expect(answersOf('swap')).toEqual([]);
      });

      it('TC-SCRUM-184-04d: what was answered before the page was loaded is under "Earlier", with what came of it', () => {
        const approval = notification({ ...swap, id: 'approval', type: 'SWAP_APPROVAL_REQUESTED', swapRequestId: 'swap-2' });
        answer([{ ...presence, presenceStatus: 'COMING', read: true }, { ...cover, read: true }, swap, approval]);
        openList();
        http().expectOne('/api/v1/swaps/swap-2').flush({ status: 'REJECTED', requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
        swapNow('DECLINED');

        expect(Array.from(document.querySelectorAll('.group-label')).map((each) => each.textContent)).toEqual(['Earlier']);
        expect([noteOf('presence'), noteOf('swap'), noteOf('approval')]).toEqual([
          "Thanks, you're coming.",
          'You declined this swap.',
          'Already decided.',
        ]);
        expect([...answersOf('swap'), ...answersOf('approval')]).toEqual([]);
        expect(answersOf('cover')).toEqual(['Yes, I can']);

        // Answered: not asked for again
        openList();
        openList();
      });

      describe('opened before what they ask is known, as on a slow network (SCRUM-221)', () => {
        const view = () => (panel()!.querySelector('[aria-busy="true"]') ? 'loading' : rows().map((each) => each.dataset['notification']));

        it('TC-SCRUM-221-16 a swap already declined never asks again, and nothing takes the place of its "Accept"', () => {
          answer([swap, { ...presence, read: false }]);
          openList();
          expect(view()).toBe('loading');
          expect(button('Accept')).toBeUndefined();
          expect(button("I'm coming")).toBeUndefined(); // It would move up, to where "Accept" was
          expect(button('Mark all as read')).toBeUndefined();

          swapNow('DECLINED');
          expect(view()).toEqual(['presence', 'swap']);
          expect(groupOf('Swap with Rui Costa?')).toBe('Earlier');
          expect(noteOf('swap')).toBe('You declined this swap.');
          expect(button('Mark all as read')).toBeDefined();
        });

        it('TC-SCRUM-221-16 waits for the week of a cover and for the approval too, and then all come at once', () => {
          const approval = notification({ id: 'approval', type: 'COVER_APPROVAL_REQUESTED', coverRequestId: 'c-2', ...shift });
          answer([{ ...cover, shiftId: 'shift-1' }, approval]);
          openList();
          expect(view()).toBe('loading');
          http().match((req) => req.url === '/api/v1/piquetes').forEach((each) => each.flush([])); // Asked before it opened, and again
          fixture.detectChanges();
          expect(view()).toBe('loading');
          http().expectOne('/api/v1/cover-requests/c-2').flush({ status: 'OPEN' });
          fixture.detectChanges();
          expect(view()).toEqual(['cover', 'approval']);
          expect(answersOf('cover')).toEqual(['Yes, I can', 'Not this time']);
          expect([answersOf('approval'), noteOf('approval')]).toEqual([[], 'Already decided.']);
        });

        it('TC-SCRUM-221-16 when the swap can not be read, the list is there with both answers: the API says if it is too late', () => {
          answer([swap]);
          openList();
          expect(view()).toBe('loading');
          http().expectOne('/api/v1/swaps/swap-1').flush('', { status: 503, statusText: 'Service Unavailable' });
          fixture.detectChanges();
          expect(answersOf('swap')).toEqual(['Accept', 'Decline']);
        });

        it('TC-SCRUM-221-16 when the swap does not come in 6 seconds, the list is there, and what comes later still corrects it', () => {
          answer([swap]);
          openList();
          vi.advanceTimersByTime(5_999);
          fixture.detectChanges();
          expect(view()).toBe('loading');
          vi.advanceTimersByTime(1);
          fixture.detectChanges();
          expect(answersOf('swap')).toEqual(['Accept', 'Decline']);
          swapNow('DECLINED');
          expect([answersOf('swap'), noteOf('swap')]).toEqual([[], 'You declined this swap.']);
        });

        it('TC-SCRUM-221-16 a list that is open never goes away for a new one, and waits for nothing it knows', () => {
          answer([swap]);
          openList();
          swapNow('PENDING');
          vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
          answer([{ ...swap, id: 'newer', swapRequestId: 'swap-2' }, swap]);
          expect(view()).toEqual(['newer', 'swap']);
          http().expectOne('/api/v1/swaps/swap-2').flush({ status: 'PENDING' });

          openList();
          openList(); // Read again, as it may have been answered on another device
          expect(view()).toEqual(['newer', 'swap']);
          swapNow('PENDING');
          http().expectOne('/api/v1/swaps/swap-2').flush({ status: 'PENDING' });
        });
      });

      it.each([
        ['ACCEPTED', {}, 'Swap done.'],
        ['AWAITING_APPROVAL', {}, 'Waiting for the supervisor.'],
        ['REJECTED', { rejectionReason: 'Both are needed.' }, 'Rejected: Both are needed.'],
        ['PENDING', { refusal: 'You are on leave.' }, "This swap can't be done. You are on leave."],
      ])('TC-SCRUM-184-04e: a swap now %s says so and asks nothing', (status, change, note) => {
        answer([swap]);
        openList();
        swapNow(status, change);
        expect(noteOf('swap')).toBe(note);
        expect(answersOf('swap')).toEqual([]);
        expect(groupOf('Swap with Rui Costa?')).toBe('Earlier');
      });

      it('TC-SCRUM-206-11 a swap whose shift changed says so under what was asked, to the colleague and to the supervisor', () => {
        const ended = { status: 'REJECTED', shiftChanged: true, rejectionReason: 'One of the two shifts changed.' };
        const people = { requesterName: 'Ana Silva', colleagueName: 'Rui Costa' };
        const approval = notification({ ...swap, id: 'approval', type: 'SWAP_APPROVAL_REQUESTED', swapRequestId: 'swap-2' });
        answer([swap, approval, { ...approval, id: 'by-supervisor', swapRequestId: 'swap-3' }]);
        openList();
        http().expectOne('/api/v1/swaps/swap-2').flush({ ...ended, ...people });
        http().expectOne('/api/v1/swaps/swap-3').flush({ status: 'REJECTED', rejectionReason: 'Both are needed.', ...people });
        swapNow('REJECTED', ended);

        const changed = "This swap can't be done. One of the two shifts changed.";
        expect([noteOf('swap'), noteOf('approval'), noteOf('by-supervisor')]).toEqual([changed, changed, 'Already decided.']);
        expect([...answersOf('swap'), ...answersOf('approval')]).toEqual([]);
      });

      it.each([
        ['one that has ended asks nothing', '2026-11-25T00:00:00Z', '2026-11-25T08:00:00Z', 'Earlier', []],
        ['one still on keeps its answers', '2026-11-25T08:00:00Z', '2026-11-25T20:00:00Z', 'Need your answer', ["I'm coming", "I can't come"]],
      ])('TC-SCRUM-184-04l: a shift of today to confirm: %s', (_, startsAt, endsAt, group, answers) => {
        vi.setSystemTime(new Date('2026-11-25T17:00:00Z'));
        answer([{ ...presence, startsAt, endsAt }]);
        openList();
        const row = document.querySelector('[data-notification="presence"]');
        expect(row?.closest('ul')?.previousElementSibling?.textContent).toBe(group);
        expect(answersOf('presence')).toEqual(answers);
        expect(noteOf('presence')).toBe(answers.length > 0 ? '' : 'The shift has ended.');
      });

      it.each([
        ['in a minute: they can be answered', '2026-11-25T17:01:00Z', true],
        ['now: they have no answers', '2026-11-25T17:00:00Z', false],
      ])('TC-SCRUM-184-04m: a cover, a swap and the approvals of a shift that starts %s', (_, startsAt, open) => {
        vi.setSystemTime(new Date('2026-11-25T17:00:00Z'));
        const soon = { startsAt, endsAt: '2026-11-25T23:00:00Z' };
        const theirs = { previousStartsAt: startsAt, previousEndsAt: soon.endsAt };
        answer([
          { ...cover, ...soon },
          { ...swap, ...theirs }, // The first of the two shifts counts, whoever has it
          { ...swap, id: 'swap-mine', swapRequestId: 'swap-9', ...other, previousStartsAt: '2026-12-01T08:00:00Z', ...soon },
          notification({ id: 'approve-cover', type: 'COVER_APPROVAL_REQUESTED', coverRequestId: 'c-2', ...soon }),
          notification({ id: 'approve-swap', type: 'SWAP_APPROVAL_REQUESTED', swapRequestId: 'swap-2', ...shift, ...theirs }),
        ]);
        openList();
        swapNow('PENDING');
        for (const [url, status] of [['swaps/swap-9', 'PENDING'], ['swaps/swap-2', 'AWAITING_APPROVAL'], ['cover-requests/c-2', 'AWAITING']]) {
          http().expectOne({ method: 'GET', url: `/api/v1/${url}` }).flush({ status });
        }
        fixture.detectChanges();
        const groupLabel = (id: string) =>
          document.querySelector(`[data-notification="${id}"]`)?.closest('ul')?.previousElementSibling?.textContent;
        for (const [id, note] of [
          ['cover', 'The shift has started.'],
          ['swap', 'One of these shifts has started.'],
          ['swap-mine', 'One of these shifts has started.'],
          ['approve-cover', 'The shift has started.'],
          ['approve-swap', 'One of these shifts has started.'],
        ]) {
          expect(answersOf(id).length, id).toBe(open ? 2 : 0);
          expect(groupLabel(id), id).toBe(open ? 'Need your answer' : 'Earlier');
          expect(noteOf(id) ?? '', id).toBe(open ? '' : note);
        }
      });

      describe('a cover that the supervisor decided', () => {
        const theirs = notification({ id: 'other', type: 'COVER_REQUESTED', coverRequestId: 'c-2', ...shift });
        const approved = notification({ id: 'decision', type: 'COVER_APPROVED', coverRequestId: 'c-1', ...shift });
        const rejected = notification({
          id: 'decision',
          type: 'COVER_REJECTED',
          coverRequestId: 'c-1',
          note: 'You are on leave that night.',
          ...shift,
        });
        const groupLabel = (id: string) =>
          document.querySelector(`[data-notification="${id}"]`)?.closest('ul')?.previousElementSibling?.textContent;

        const decisions: [string, AppNotification, string][] = [
          ['approved', approved, 'You are covering this shift.'],
          ['rejected', rejected, 'Rejected: You are on leave that night.'],
          ['rejected with no reason', { ...rejected, note: null }, 'Rejected: no reason given'],
        ];

        it.each(decisions)('TC-SCRUM-184-04n: %s before the page was loaded, it asks nothing and says so', (_, decision, note) => {
          answer([cover, theirs, decision]);
          openList();

          expect(answersOf('cover')).toEqual([]);
          expect(noteOf('cover')).toBe(note);
          expect(groupLabel('cover')).toBe('Earlier');
          // The request for another place still asks
          expect(answersOf('other')).toEqual(['Yes, I can', 'Not this time']);
          expect(groupLabel('other')).toBe('Need your answer');
        });

        it.each(decisions)('TC-SCRUM-184-04o: %s with the list open, after "Yes, I can", it moves to "Earlier"', (_, decision, note) => {
          answer([cover]);
          openList();
          button('Yes, I can').click();
          read('cover');
          http()
            .expectOne({ method: 'POST', url: '/api/v1/cover-requests/c-1/accept' })
            .flush({ status: 'AWAITING_APPROVAL' }, { status: 202, statusText: 'Accepted' });
          fixture.detectChanges();
          expect(noteOf('cover')).toBe('Waiting for the supervisor.');

          vi.advanceTimersByTime(30_000);
          answer([decision, { ...cover, read: true }]);

          expect(answersOf('cover')).toEqual([]);
          expect(noteOf('cover')).toBe(note);
          expect(groupLabel('cover')).toBe('Earlier');
        });

        it('TC-SCRUM-184-04p: rejected and then covered by someone else, it says that theirs was rejected', () => {
          answer([cover, rejected, notification({ id: 'filled', type: 'COVER_FILLED', coverRequestId: 'c-1', ...shift })]);
          openList();

          expect(answersOf('cover')).toEqual([]);
          expect(noteOf('cover')).toBe('Rejected: You are on leave that night.');
        });
      });

      it('TC-SCRUM-184-04g: "Mark all as read" leaves first only what still needs an answer', () => {
        answer([cover, presence]);
        openList();
        button('Mark all as read').click();
        fixture.detectChanges();
        http().expectOne({ method: 'POST', url: '/api/v1/notifications/read' }).flush(null);
        expect(groupOf('Can you cover a shift?')).toBe('Earlier');
        expect(document.querySelector('.group-label + ul [data-notification]')?.getAttribute('data-notification')).toBe('presence');
      });

      it('TC-SCRUM-184-04h: a swap answered in its dialog is answered in the list too', () => {
        answer([swap]);
        openList();
        swapNow('PENDING');
        rows()[0].click();
        const pending = { id: 'swap-1', status: 'PENDING', requesterName: 'Rui Costa', colleagueName: 'Synthetic Member' };
        http().expectOne({ method: 'GET', url: '/api/v1/swaps/swap-1' }).flush(pending);
        TestBed.tick();
        document.querySelector<HTMLButtonElement>('app-swap-dialog .btn-close')!.click();
        vi.advanceTimersByTime(500);
        swapNow('DECLINED');
        expect(noteOf('swap')).toBe('You declined this swap.');
        expect(groupOf('Swap with Rui Costa?')).toBe('Need your answer'); // It stays where it was tapped
      });

      it('TC-SCRUM-184-07d: "I can\'t come" names the shift and sends nothing until they confirm; "I\'m coming" is one tap', () => {
        answer([presence]);
        openList();
        button("I can't come").click();
        TestBed.tick();
        const question = document.querySelector('app-cannot-come-dialog')!;
        expect(question.textContent).toContain("Tell them you can't come?");
        expect(question.textContent).toContain('Saturday 5 December, 20:00 – 08:00 (next day)');
        expect(question.textContent).toContain("Your place opens now and Escala asks colleagues to cover. You can't undo this.");

        document.querySelector<HTMLButtonElement>('app-cannot-come-dialog .dialog-secondary')!.click();
        vi.advanceTimersByTime(500);
        TestBed.tick();
        http().expectNone((request) => request.method === 'POST'); // Not even marked read
        expect(answersOf('presence')).toEqual(["I'm coming", "I can't come"]);

        button("I'm coming").click();
        read('presence');
        http().expectOne({ method: 'POST', url: '/api/v1/slots/s-1/presence' }).flush({});
        fixture.detectChanges();
        expect(noteOf('presence')).toBe("Thanks, you're coming.");
        expect((document.activeElement as HTMLElement).dataset['notification']).toBe('presence');
      });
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
        button('Yes, I can').click();
        fixture.detectChanges();
      }

      function accepted(answer: object, status = 200, statusText = 'OK'): void {
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/notifications/n-9/read').flush(null);
        http()
          .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/cover-requests/c-1/accept')
          .flush(answer, { status, statusText });
        fixture.detectChanges();
      }

      // A second tap: the notification is already read
      function acceptedAgain(answer: object): void {
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/cover-requests/c-1/accept').flush(answer);
        fixture.detectChanges();
      }

      function note(): string | undefined {
        return document.querySelector('.panel .cover-note')?.textContent?.trim();
      }

      it('TC-SCRUM-73-07 is accepted in one tap from the bell, and says the shift is theirs', () => {
        answer([asked]);
        openList();

        accept();
        expect(isOff(button('Yes, I can'))).toBe(true);
        accept(); // Sends nothing: one POST is expected below
        accepted({ coverRequestId: 'c-1', slotId: 's-1', assignmentId: 'a-1' });

        expect(button('Yes, I can')).toBeUndefined();
        expect(note()).toBe('You are covering this shift.');
      });

      it('TC-SCRUM-73-02 says when someone else covered it first', () => {
        answer([asked]);
        openList();
        accept();
        accepted({ status: 409, code: 'already_filled' }, 409, 'Conflict');

        expect(button('Yes, I can')).toBeUndefined();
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

      it('keeps "Yes, I can" when the answer is not one it knows, and says to try again', () => {
        answer([asked]);
        openList();
        accept();
        accepted({}, 503, 'Service Unavailable');

        expect(isOff(button('Yes, I can'))).toBe(false);
        expect(note()).toBe('Could not accept. Try again.');
      });

      it('TC-SCRUM-204-11 while the member is checked again, says to try again in a moment and keeps "Yes, I can"', () => {
        answer([asked]);
        openList();
        accept();
        accepted({ status: 409, message: 'Check pending', refusalDetail: { code: 'check_pending' } }, 409, 'Conflict');

        expect(note()).toBe('Escala is checking your shifts again. Try again in a moment.');
        expect(isOff(button('Yes, I can'))).toBe(false);

        // The check is back: the slot is theirs
        accept();
        acceptedAgain({ coverRequestId: 'c-1', slotId: 's-1', assignmentId: 'a-1' });
        expect(note()).toBe('You are covering this shift.');
      });

      it('TC-SCRUM-204-12 says which rule refuses the member, and takes both answers away', () => {
        answer([asked]);
        openList();
        accept();
        accepted({ status: 409, message: 'Not enough rest between this shift and another one.', refusalDetail: { code: 'rules', rules: ['RN07'] } }, 409, 'Conflict');

        expect(note()).toBe("You can't take it. Not enough rest between this shift and another one.");
        expect(button('Yes, I can')).toBeUndefined();
        expect(button('Not this time')).toBeUndefined();
      });

      it.each<[string, unknown]>([
        ['nothing', null],
        ['an empty sentence', { status: 409, message: '' }],
        ['a code it does not know', { status: 409, code: 'something_new' }],
        ['a sentence that is not text', { status: 409, message: { en: 'No' } }],
      ])('TC-SCRUM-204-15 keeps "Yes, I can" when the answer has %s', (_, body) => {
        answer([]);
        expect(coverAnswer(409, body)).toEqual({ note: 'Could not accept. Try again.', done: false });
      });

      it('TC-SCRUM-204-15 has words for a rule that the API only names', () => {
        answer([]);
        expect(coverAnswer(409, { message: 'Unavailable then. RN99' }).note).toBe(
          "You can't take it. Unavailable then. A rule refuses it.",
        );
      });

      it('shows no answer once the shift is covered', () => {
        answer([
          { ...notification({ id: 'n-10', type: 'COVER_FILLED', role: 'DRIVER', coverRequestId: 'c-1' }) },
          { ...asked, read: true },
        ]);
        openList();

        expect(button('Yes, I can')).toBeUndefined();
        const row = document.querySelector('[data-notification="n-9"]')?.closest('li');
        expect(row?.querySelector('.cover-note')?.textContent).toBe('Already covered.');
      });

      describe('of a shift that the member is on already (SCRUM-221)', () => {
        const ME = users.find((each) => each.role === 'MEMBER')!.id;
        const request = { ...asked, shiftId: 'shift-1', createdAt: '2026-11-25T10:00:00Z' };
        const times = { startsAt: request.startsAt, endsAt: request.endsAt };
        const news = (change: Partial<AppNotification>) =>
          notification({ id: 'news', createdAt: '2026-11-25T14:00:00Z', read: true, ...times, ...change });
        const covering = 'You are covering this shift.';
        const assigned = 'You are on this shift.';

        // GET /api/v1/piquetes?week=: who is on the shift asked about, and on another one of that week
        function week(holder: string | null, shiftId = 'shift-1'): void {
          const place = (id: string, memberId: string | null) => ({ id, role: 'DRIVER', status: memberId ? 'FILLED' : 'OPEN', memberId });
          const asks = http().expectOne((req) => req.url === '/api/v1/piquetes');
          expect(asks.request.params.get('week')).toBe('2026-W49');
          asks.flush([
            { id: shiftId, dutyDate: '2026-12-05', ...times, slots: [place('s-1', 'someone'), place('s-2', holder)] },
            { id: 'shift-2', dutyDate: '2026-12-04', slots: [place('s-3', 'someone')] },
          ]);
          fixture.detectChanges();
        }

        it.each<[string, Partial<AppNotification>[], string]>([
          ['because they covered it', [], covering],
          ['because the supervisor put them there', [{ type: 'ADDED_TO_SHIFT', shiftId: 'shift-1' }], assigned],
          ['because of a swap', [{ type: 'SWAP_APPLIED', previousStartsAt: '2026-12-01T08:00:00Z' }], assigned],
          [
            'because they covered it, after another shift was given to them',
            [{ type: 'ADDED_TO_SHIFT', shiftId: 'shift-2', startsAt: '2026-12-04T20:00:00Z' }],
            covering,
          ],
          [
            'because they covered it, long after the supervisor had taken them off it',
            [{ type: 'ADDED_TO_SHIFT', shiftId: 'shift-1', createdAt: '2026-11-24T10:00:00Z' }],
            covering,
          ],
          // A supervisor is told of every cover, also of their own
          ['because they covered it, as a supervisor', [{ type: 'COVER_FILLED', coverRequestId: 'c-1' }], covering],
        ])('TC-SCRUM-221-10 says so in the place of its answers, from the first moment the list is open: %s', (_, others, words) => {
          answer([...others.map(news), request]);
          week(ME);
          openList();

          expect(button('Yes, I can')).toBeUndefined();
          expect(button('Not this time')).toBeUndefined();
          expect(document.querySelector('[data-notification="n-9"]')?.closest('li')?.querySelector('.cover-note')?.textContent).toBe(words);
          expect(groupOf('Can you cover a shift?')).toBe('Earlier');
          week(ME); // Read again, as something may have changed
          expect(button('Yes, I can')).toBeUndefined();
        });

        it.each<[string, () => void]>([
          ['nobody is on the place', () => week(null)],
          ['a colleague is', () => week('someone else')],
          ['they are on another shift', () => week(ME, 'shift-9')],
          [
            'the week can not be read',
            () =>
              http()
                .expectOne((req) => req.url === '/api/v1/piquetes')
                .flush('', { status: 503, statusText: 'Service Unavailable' }),
          ],
        ])('TC-SCRUM-221-11 keeps both answers when %s', (_, read) => {
          answer([request]);
          read();
          openList();
          read();
          fixture.detectChanges();

          expect(button('Yes, I can')).toBeDefined();
          expect(button('Not this time')).toBeDefined();
          expect(note()).toBe('');
          expect(groupOf('Can you cover a shift?')).toBe('Need your answer');
        });

        it('TC-SCRUM-221-11 reads the week again when something new is said of it, also with the list open', () => {
          answer([request]);
          week(null);
          openList();
          week(null);
          vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
          answer([request]);
          http().expectNone((req) => req.url === '/api/v1/piquetes');

          vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
          answer([news({ type: 'ADDED_TO_SHIFT', shiftId: 'shift-1' }), request]);
          week(ME);
          expect(button('Yes, I can')).toBeUndefined();
          expect(document.querySelector('[data-notification="n-9"]')?.closest('li')?.querySelector('.cover-note')?.textContent).toBe(assigned);

          // Taken off it again: it can be answered
          vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
          answer([
            news({ id: 'off', type: 'REMOVED_FROM_SHIFT', shiftId: 'shift-1', createdAt: '2026-11-25T14:30:00Z' }),
            news({ type: 'ADDED_TO_SHIFT', shiftId: 'shift-1' }),
            request,
          ]);
          week(null);
          expect(button('Yes, I can')).toBeDefined();
        });

        it('TC-SCRUM-221-11 stays where it was tapped after "Yes, I can", and reads nothing for a shift that has started', () => {
          answer([request]);
          week(null);
          openList();
          week(null);
          accept();
          accepted({ coverRequestId: 'c-1', slotId: 's-2', assignmentId: 'a-1' });
          expect(note()).toBe(covering);

          vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
          answer([news({ type: 'SHIFT_TIMES_CHANGED', shiftId: 'shift-2' }), request]);
          week(ME);
          expect(groupOf('Can you cover a shift?')).toBe('Need your answer');
          expect(document.querySelector('[data-notification="n-9"]')?.closest('li')?.querySelector('.cover-note')?.textContent).toBe(covering);

          vi.advanceTimersByTime(NOTIFICATIONS_EVERY_MS);
          answer([{ ...request, id: 'n-11', startsAt: '2026-11-25T14:00:00Z' }]);
          http().expectNone((req) => req.url === '/api/v1/piquetes');
        });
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
        if (decision === 'CANNOT_COME') {
          confirmCannotCome();
        }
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

      it("TC-SCRUM-221-06 sends I can't come and says who was told, and never that others were asked", () => {
        answer([asked]);
        openList();

        press("I can't come", 'CANNOT_COME');
        expect(note()).toBe("Thanks, you can't come. The supervisor was told, and Escala started looking for someone to cover it.");
      });

      it('keeps the buttons when the answer could not be sent', () => {
        answer([asked]);
        openList();

        press("I'm coming", 'COMING', 500);
        expect(note()).toBe('Could not send your answer. Try again.');
        expect(isOff(button("I'm coming"))).toBe(false);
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
      it('TC-SCRUM-71-02 TC-SCRUM-182-32 tells the member their place was opened', () => {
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
        expect(copy.detail).toContain('Your place was opened for others to cover.');
      });

      it("TC-SCRUM-71-01 tells the supervisor the member can't come, or didn't confirm", () => {
        answer([]);
        const slot = { id: 'n-41', type: 'SLOT_OPENED' as const, role: 'DRIVER' as const, startsAt: '2026-11-26T20:00:00Z', endsAt: '2026-11-27T08:00:00Z' };
        expect(notificationCopy(notification({ ...slot, reason: 'CANNOT_COME' })).detail).toContain("The member can't come");
        expect(notificationCopy(notification({ ...slot, reason: 'NO_ANSWER' })).detail).toContain("The member didn't confirm");
      });
    });

    describe('a place nobody took (SCRUM-86)', () => {
      const alert = notification({
        id: 'n-60',
        type: 'COVER_ESCALATED',
        reason: 'NO_CANDIDATES',
        role: 'DRIVER',
        coverRequestId: 'c-9',
        startsAt: '2026-12-05T20:00:00Z',
        endsAt: '2026-12-06T08:00:00Z',
      });
      const assignButton = () => document.querySelector<HTMLButtonElement>('.panel .assign-directly');

      it('TC-SCRUM-86-02 lets the supervisor assign someone from the alert, and says what came of it', async () => {
        answer([alert]);
        openList();
        assignButton()!.click();
        fixture.detectChanges();
        http().expectOne('/api/v1/notifications/n-60/read').flush(null);
        http()
          .expectOne({ method: 'POST', url: '/api/v1/cover-requests/c-9/direct-checks' })
          .flush({ code: 'already_filled' }, { status: 409, statusText: 'Conflict' });
        const dialog = document.querySelector<HTMLElement>('app-direct-assign-dialog')!;
        expect(dialog.textContent).toContain('Driver, Sat 5 Dec, 20:00 – 08:00 (next day)');
        dialog.querySelector<HTMLButtonElement>('.btn-close')!.click();
        await vi.advanceTimersByTimeAsync(500);
        fixture.detectChanges();

        expect(document.querySelector('.panel .cover-note')?.textContent?.trim()).toBe('Someone else already has this place.');
        expect(assignButton()).toBeNull();
      });

      it('no longer offers it once the shift is covered, or started', () => {
        const filled = notification({ id: 'n-61', type: 'COVER_FILLED', coverRequestId: 'c-9' });
        answer([filled, alert, { ...alert, id: 'n-62', coverRequestId: 'c-8', startsAt: '2020-12-05T20:00:00Z' }]);
        openList();
        expect(assignButton()).toBeNull();
      });

      it('TC-SCRUM-86-03 tells the member assigned, always with the reason', () => {
        answer([]);
        const assigned = { ...alert, type: 'COVER_ASSIGNED' as const, reason: null, note: 'Only driver nearby' };
        expect(notificationCopy(assigned)).toEqual({
          title: 'You were assigned to a shift',
          detail:
            'Driver, Sat 5 Dec, 20:00 – 08:00 (next day). Nobody took it, so a supervisor assigned you. Reason: Only driver nearby',
        });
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
        swapNow('PENDING');
        expect(document.querySelector('.panel .row-title')?.textContent?.trim()).toBe('Swap with Rui Costa?');

        accept();
        expect(isOff(button('Accept'))).toBe(true);
        accept(); // Sends nothing: one POST is expected below
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/notifications/n-30/read').flush(null);
        http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-1/accept').flush({});
        fixture.detectChanges();

        expect(button('Accept')).toBeUndefined();
        expect(note()).toBe('Swap done.');
      });

      it('shows the reason when the swap can no longer be done', () => {
        answer([{ ...asked, read: true }]);
        openList();
        swapNow('PENDING');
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
        swapNow('PENDING');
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
          expect(isOff(button('Accept'))).toBe(true);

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

        it('TC-SCRUM-206-14 says that a shift changed, never that the swap is done, when it ends during the check', () => {
          acceptedAndChecking();
          read({ ...pending, status: 'REJECTED', shiftChanged: true });

          expect(note()).toBe("This swap can't be done. One of the two shifts changed.");
          expect(button('Accept')).toBeUndefined();
        });

        it('TC-SCRUM-187-07 stops at once when the check failed, and Accept stays', () => {
          acceptedAndChecking();
          read({ ...pending, checkFailed: true });

          expect(note()).toBe("We couldn't check this swap. Try again.");
          expect(isOff(button('Accept'))).toBe(false);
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
          expect(isOff(button('Accept'))).toBe(false);
        });
      });

      it('says the swap cannot be done when the answer has no sentence', () => {
        answer([{ ...asked, id: 'n-31', read: true }]);
        openList();
        swapNow('PENDING');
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
        http().expectOne('/api/v1/swaps/swap-7').flush({ status: 'AWAITING_APPROVAL', requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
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
        http().expectOne('/api/v1/swaps/swap-7').flush({ status: 'AWAITING_APPROVAL', requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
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
          .flush({ status: 'AWAITING', vacatedMemberName: 'Ana Silva', awaitingMemberId: 'm-rui', awaitingMemberName: 'Rui Costa' });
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

      describe('a cover that the rules check again (SCRUM-204)', () => {
        beforeEach(() => {
          answer([coverApproval]);
          openList();
          http()
            .expectOne('/api/v1/cover-requests/c-7')
            .flush({ status: 'AWAITING', vacatedMemberName: 'Ana Silva', awaitingMemberId: 'm-rui', awaitingMemberName: 'Rui Costa' });
          fixture.detectChanges();
        });

        function approve(body: object | null, status = 409): void {
          button('Approve').click();
          fixture.detectChanges();
          http()
            .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/cover-requests/c-7/approve')
            .flush(body, { status, statusText: status === 200 ? 'OK' : 'Conflict' });
          fixture.detectChanges();
        }

        it('TC-SCRUM-204-13 while the member is checked again, says to try again in a moment and keeps both answers', () => {
          approve({ status: 409, message: 'Check pending', refusalDetail: { code: 'check_pending' } });

          expect(note()).toBe("Escala is checking this member's shifts again. Try again in a moment.");
          expect(isOff(button('Reject'))).toBe(false);
          approve({}, 200);
          expect(note()).toBe('Approved.');
        });

        it('TC-SCRUM-204-14 says which rule refuses the member, and leaves only Reject, which still works', () => {
          approve({ status: 409, message: 'Over the weekly hours limit with this shift.', refusalDetail: { code: 'rules', rules: ['RN12'] } });

          expect(note()).toBe("Can't be approved. Over the weekly hours limit with this shift.");
          expect(button('Approve')).toBeUndefined();
          button('Reject').click();
          fixture.detectChanges();
          const reason = document.querySelector<HTMLTextAreaElement>('.panel textarea.reject-reason')!;
          reason.value = 'Too many hours that week.';
          reason.dispatchEvent(new Event('input'));
          document.querySelector<HTMLButtonElement>('.panel button.send-reject')!.click();
          fixture.detectChanges();
          const sent = http().expectOne((req) => req.method === 'POST' && req.url === '/api/v1/cover-requests/c-7/reject');
          expect(sent.request.body).toEqual({ reason: 'Too many hours that week.', memberId: 'm-rui' });
          sent.flush({});
          fixture.detectChanges();
          expect(note()).toBe('Rejected.');
        });

        it.each<[string, object | null]>([
          ['nothing', null],
          ['a code it does not know', { status: 409, code: 'something_new' }],
        ])('TC-SCRUM-204-15 keeps both answers when the refusal has %s', (_, body) => {
          approve(body);

          expect(note()).toBe('Could not send. Try again.');
          expect(isOff(button('Approve'))).toBe(false);
          expect(isOff(button('Reject'))).toBe(false);
        });

        it.each(['not_awaiting', 'closed'])('TC-SCRUM-204-15 has no answers left once the cover is %s', (code) => {
          approve({ status: 409, code, reason: null });

          expect(note()).toBe('This is no longer waiting for approval.');
          expect(button('Approve')).toBeUndefined();
          expect(button('Reject')).toBeUndefined();
        });

        it('TC-SCRUM-204-16 says when the rules accepted the member, not that they still do', () => {
          const detail = () => document.querySelector('.panel .row-detail')?.textContent;
          expect(detail()).toBe(
            'Driver, Sat 5 Dec, 20:00 – 08:00 (next day). The member passed the rules check when asked.',
          );
          expect(notificationCopy(swapApproval).detail).toBe(
            'Driver, Sat 5 Dec, 20:00 – 08:00 (next day) and Driver, Tue 1 Dec, 08:00 – 20:00. Both passed the rules check when it was accepted.',
          );
        });
      });

      it('TC-SCRUM-204-15 has no answers left once a swap is closed, and says why', () => {
        answer([]);
        expect(
          decisionAnswer('approve', 409, {
            message: 'This swap is no longer waiting for approval.',
            errors: [{ field: 'id', code: 'already_closed' }],
          }),
        ).toEqual({ note: 'This swap is no longer waiting for approval.', done: true });
      });

      it('keeps Reject when a swap can no longer be approved', () => {
        answer([swapApproval]);
        openList();
        http().expectOne('/api/v1/swaps/swap-7').flush({ status: 'AWAITING_APPROVAL', requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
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

      describe('a swap that is checked again when it is approved (SCRUM-229)', () => {
        beforeEach(() => {
          answer([swapApproval]);
          openList();
          http().expectOne('/api/v1/swaps/swap-7').flush({ status: 'AWAITING_APPROVAL', requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
          fixture.detectChanges();
        });

        function approve(body: object, status = 409): void {
          button('Approve').click();
          fixture.detectChanges();
          http()
            .expectOne((req) => req.method === 'POST' && req.url === '/api/v1/swaps/swap-7/approve')
            .flush(body, { status, statusText: status === 200 ? 'OK' : 'Conflict' });
          fixture.detectChanges();
        }

        it('TC-SCRUM-229-07 says that both members are being checked, and to try again; approving again works', () => {
          approve({ status: 409, message: 'Check pending', refusalDetail: { code: 'check_pending' } });

          expect(note()).toBe('Escala is checking both members again. Try again in a moment.');
          expect(isOff(button('Approve'))).toBe(false);
          expect(isOff(button('Reject'))).toBe(false);
          approve({}, 200);
          expect(note()).toBe('Approved.');
        });

        it('TC-SCRUM-229-08 once the rules refuse one of them, says who and why, and leaves only Reject', () => {
          approve({ status: 409, message: 'Check pending', refusalDetail: { code: 'check_pending' } });
          approve({
            status: 409,
            message: "This swap can't be approved. Rui Costa: Over the weekly hours limit with this shift.",
            errors: [{ field: 'id', code: 'not_eligible' }],
            refusalDetail: { code: 'members_refused', members: [{ memberName: 'Rui Costa', rules: ['RN12'] }] },
          });

          expect(note()).toBe("This swap can't be approved. Rui Costa: Over the weekly hours limit with this shift.");
          expect(button('Approve')).toBeUndefined();
          expect(isOff(button('Reject'))).toBe(false);
        });
      });

      it('names the member of each acceptance: after a rejection, the new one shows who accepted next', () => {
        const next = { ...coverApproval, id: 'n-44', createdAt: '2026-12-01T11:00:00Z' };
        answer([next, { ...coverApproval, createdAt: '2026-12-01T10:00:00Z' }]);
        openList();
        const reads = http().match('/api/v1/cover-requests/c-7');
        expect(reads.length).toBe(2);
        reads[0].flush({ status: 'AWAITING', vacatedMemberName: 'Ana Silva', awaitingMemberId: 'm-marta', awaitingMemberName: 'Marta Reis' });
        reads[1].flush({ status: 'AWAITING', vacatedMemberName: 'Ana Silva', awaitingMemberId: 'm-rui', awaitingMemberName: 'Rui Costa' });
        fixture.detectChanges();

        const who = [...document.querySelectorAll('.panel .approval-who')].map((each) => each.textContent?.trim());
        expect(who).toEqual(['Ana Silva leaves, Marta Reis comes in.', 'Ana Silva leaves, Rui Costa comes in.']);
        expect(document.querySelectorAll('.panel button.approve').length).toBe(1);
      });

      it('offers no Approve once the swap was applied by another supervisor', () => {
        answer([swapApproval, notification({ id: 'n-42', type: 'SWAP_APPLIED', swapRequestId: 'swap-7', read: true })]);
        openList();
        http().expectOne('/api/v1/swaps/swap-7').flush({ status: 'AWAITING_APPROVAL', requesterName: 'Ana Silva', colleagueName: 'Rui Costa' });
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
        button('Yes, I can').click();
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
