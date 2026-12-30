import { TestBed } from '@angular/core/testing';
import { DraftShift, emptyAssigned } from './schedule-model';
import { SlotRole } from './piquete';
import {
  PublicationConflict,
  PublicationOutcome,
  SchedulePublisher,
  conflictLines,
  periodOf,
  publicationRequest,
} from './schedule-publication';
import { http, signInAs, testProviders } from '../testing/test-support';

/** Publishing a week: what is sent, how the checks are followed, and how each conflict reads. */
describe('Schedule publication', () => {
  function shift(change: Partial<DraftShift>): DraftShift {
    return {
      id: 'p-1',
      dutyDate: '2026-12-02',
      start: 8 * 60,
      end: 20 * 60,
      crew: { CREW_CHIEF: 1, DRIVER: 1, CREW_MEMBER: 2 },
      assigned: emptyAssigned(),
      slots: [],
      change: 'published',
      ...change,
    };
  }

  describe('the request', () => {
    it('TC-SCRUM-168-01 sends the slots that require TAS as an entry of their own, and who is on them', () => {
      const [sent] = publicationRequest(
        '2026-11-30',
        [
          shift({
            crew: { CREW_CHIEF: 0, DRIVER: 2, CREW_MEMBER: 1 },
            assigned: { CREW_CHIEF: [], DRIVER: ['m-rui', 'm-joao'], CREW_MEMBER: [] },
            tas: { CREW_CHIEF: 0, DRIVER: 1, CREW_MEMBER: 1 },
            onTas: { CREW_CHIEF: [], DRIVER: ['m-rui'], CREW_MEMBER: [] },
          }),
        ],
        '2026-12-01',
      ).shifts;
      expect(sent.crew).toEqual([
        { role: 'CREW_CHIEF', count: 0 },
        { role: 'DRIVER', count: 1, requiresTas: true },
        { role: 'DRIVER', count: 1 },
        { role: 'CREW_MEMBER', count: 1, requiresTas: true },
        { role: 'CREW_MEMBER', count: 0 },
      ]);
      expect(sent.assigned).toEqual([
        { role: 'DRIVER', memberId: 'm-rui', requiresTas: true },
        { role: 'DRIVER', memberId: 'm-joao' },
      ]);
    });

    it('TC-SCRUM-161-07 sends the licence class the Driver role needs, and nothing when it is not required', () => {
      const [needsC, notRequired, noDrivers] = publicationRequest(
        '2026-11-30',
        [
          shift({ id: 'p-1', licence: 'C' }),
          shift({ id: 'p-2', licence: null }),
          shift({ id: 'p-3', crew: { CREW_CHIEF: 1, DRIVER: 0, CREW_MEMBER: 1 }, licence: 'CE' }),
        ],
        '2026-12-01',
      ).shifts;
      expect(needsC.driverLicenceClass).toBe('C');
      expect('driverLicenceClass' in notRequired).toBe(false);
      expect('driverLicenceClass' in noDrivers).toBe(false);
    });

    it('sends every shift from today on, with its crew, its members and its times in UTC', () => {
      const request = publicationRequest(
        '2026-11-30',
        [
          shift({ id: 'p-old', dutyDate: '2026-11-30' }),
          shift({
            id: 'p-1',
            assigned: { CREW_CHIEF: ['m-ana'], DRIVER: [], CREW_MEMBER: ['m-rui', 'm-joao'] },
            change: 'edited',
          }),
          shift({
            id: 'new-1',
            dutyDate: '2026-12-03',
            start: 20 * 60,
            end: 32 * 60,
            change: 'new',
          }),
        ],
        '2026-12-01',
      );

      expect(request.week).toBe('2026-W49');
      expect(request.shifts.map((each) => each.key)).toEqual(['p-1', 'new-1']); // Monday has passed: never sent
      expect(request.shifts[0]).toEqual({
        key: 'p-1',
        id: 'p-1',
        dutyDate: '2026-12-02',
        period: 'DAY',
        startsAt: '2026-12-02T08:00:00Z',
        endsAt: '2026-12-02T20:00:00Z',
        crew: [
          { role: 'CREW_CHIEF', count: 1 },
          { role: 'DRIVER', count: 1 },
          { role: 'CREW_MEMBER', count: 2 },
        ],
        assigned: [
          { role: 'CREW_CHIEF', memberId: 'm-ana' },
          { role: 'CREW_MEMBER', memberId: 'm-rui' },
          { role: 'CREW_MEMBER', memberId: 'm-joao' },
        ],
      });
      // A new shift has no id yet; a night shift ends the next morning
      expect(request.shifts[1]).toMatchObject({
        id: null,
        period: 'NIGHT',
        startsAt: '2026-12-03T20:00:00Z',
        endsAt: '2026-12-04T08:00:00Z',
      });
    });

    it('TC-SCRUM-202-03 sends who the supervisor saw on each shift, also on one they deleted', () => {
      const seen = { 'p-1': [{ role: 'DRIVER' as const, memberId: 'm-rui' }], 'p-deleted': [] };
      const request = publicationRequest('2026-11-30', [shift({ id: 'p-1' })], '2026-12-01', seen);

      expect(request.shifts.map((each) => each.id)).toEqual(['p-1']);
      expect(request.seen).toEqual([
        { shiftId: 'p-1', assigned: [{ role: 'DRIVER', memberId: 'm-rui' }] },
        { shiftId: 'p-deleted', assigned: [] },
      ]);
    });

    it('writes the times on the Lisbon clock, in summer too', () => {
      const request = publicationRequest(
        '2027-06-28',
        [shift({ id: 'p-s', dutyDate: '2027-06-30' })],
        '2027-06-28',
      );
      expect(request.shifts[0].startsAt).toBe('2027-06-30T07:00:00Z');
    });

    it('calls a shift from 08:00 to before 20:00 a day shift, and any other a night shift', () => {
      expect(periodOf(shift({ start: 8 * 60, end: 20 * 60 }))).toBe('DAY');
      expect(periodOf(shift({ start: 19 * 60, end: 23 * 60 }))).toBe('DAY');
      expect(periodOf(shift({ start: 0, end: 8 * 60 }))).toBe('NIGHT');
      expect(periodOf(shift({ start: 20 * 60, end: 32 * 60 }))).toBe('NIGHT');
      expect(periodOf(shift({ start: 14 * 60, end: 26 * 60 }))).toBe('NIGHT');
    });
  });

  describe('the conflicts', () => {
    const members = [{ id: 'm-ana', name: 'Ana Costa', roles: ['CREW_CHIEF' as const] }];
    const shifts = [shift({ id: 'p-1' })];

    it('names the shift and the member, with what each broken rule means', () => {
      const lines = conflictLines(
        [
          { type: 'EMPTY_SHIFT', shiftKey: 'p-1', shiftId: 'p-1', dutyDate: '2026-12-02' },
          {
            type: 'INELIGIBLE',
            shiftKey: 'p-1',
            shiftId: 'p-1',
            dutyDate: '2026-12-02',
            memberId: 'm-ana',
            role: 'CREW_CHIEF',
            rules: ['RN05'],
          },
          {
            type: 'INELIGIBLE',
            shiftKey: 'p-1',
            shiftId: 'p-1',
            dutyDate: '2026-12-02',
            memberId: 'm-x',
            role: 'DRIVER',
            rules: ['RN01', 'RN06'],
          },
          {
            type: 'NOT_CHECKED',
            shiftKey: 'p-1',
            shiftId: 'p-1',
            dutyDate: '2026-12-02',
            memberId: 'm-ana',
            role: 'CREW_CHIEF',
          },
        ],
        shifts,
        members,
      );

      expect(lines.map((line) => line.shift)).toEqual(
        Array(4).fill('Wednesday 2 December, 08:00 – 20:00'),
      );
      expect(lines.map((line) => line.problem)).toEqual([
        'Nobody is on this shift. Add someone to it or delete it.',
        'Ana Costa (Crew chief) is on another shift at the same time.',
        "A member (Driver) isn't on the active roster, so they can't be scheduled. They also said they can't come during this shift.",
        "Ana Costa (Crew chief) couldn't be checked. Publish again to check them again.",
      ]);
      expect(lines.every((line) => line.shiftKey === 'p-1')).toBe(true);
    });

    it('TC-SCRUM-202-03, -05 says who is on a changed shift now, and what publishing again does to them', () => {
      const changed = (id: string, ...onShift: PublicationConflict['onShift'] & object) => ({
        type: 'SHIFT_CHANGED' as const,
        shiftKey: id,
        shiftId: id,
        dutyDate: '2026-12-02',
        onShift,
      });
      const ana = { role: 'CREW_CHIEF' as const, memberId: 'm-ana', memberName: 'Ana Costa' };
      const rui = { role: 'DRIVER' as const, memberId: 'm-rui', memberName: 'Rui Almeida' };
      const joao = { role: 'CREW_MEMBER' as const, memberId: 'm-joao', memberName: 'João Pereira' };
      const kept = { CREW_CHIEF: ['m-ana'], DRIVER: ['m-rui'], CREW_MEMBER: [] };

      const lines = conflictLines(
        [
          changed('p-stay', ana, rui),
          changed('p-leave', ana, rui, joao),
          changed('p-empty'),
          changed('p-deleted', joao),
          changed('p-new', joao),
          changed('p-untouched', ana, rui),
          changed('p-more', ana, rui, joao),
          changed('p-left'),
        ],
        [
          shift({ id: 'p-stay', assigned: kept, change: 'edited' }),
          shift({ id: 'p-leave', assigned: { ...kept, DRIVER: [] }, change: 'edited' }),
          shift({ id: 'p-empty', change: 'edited' }),
          shift({ id: 'p-untouched', assigned: kept }),
          shift({ id: 'p-more', assigned: kept }), // Another publication gave it one more place
          shift({ id: 'p-left', assigned: kept }),
        ],
        [], // The names come with the conflict, also before the members are loaded
        [shift({ id: 'p-deleted' })],
      );

      expect(lines.map((line) => line.problem)).toEqual([
        'On this shift now: Ana Costa (Crew chief) and Rui Almeida (Driver). If you publish again, they stay on it with your changes.',
        'On this shift now: Ana Costa (Crew chief), Rui Almeida (Driver) and João Pereira (Crew member). If you publish again, your changes take Rui Almeida and João Pereira off it.',
        'Nobody is on this shift now.',
        'On this shift now: João Pereira (Crew member). You deleted it: if you publish again, it is cancelled for them.',
        'On this shift now: João Pereira (Crew member). It was published while you were editing: if you publish again, it stays.',
        'On this shift now: Ana Costa (Crew chief) and Rui Almeida (Driver). If you publish again, they stay on it.',
        'On this shift now: Ana Costa (Crew chief), Rui Almeida (Driver) and João Pereira (Crew member). If you publish again, they stay on it.',
        'Nobody is on this shift now.',
      ]);
      // One deleted has no shift to show; one that is not on the page yet still says its day
      expect(lines.map((line) => line.shiftKey)).toEqual(['p-stay', 'p-leave', 'p-empty', null, null, 'p-untouched', 'p-more', 'p-left']);
      expect(lines[3].shift).toBe('Wednesday 2 December, 08:00 – 20:00');
      expect(lines[4].shift).toBe('Wednesday 2 December');
      expect(lines.every((line) => line.changed)).toBe(true);
    });

    it('TC-SCRUM-202-05 says who comes back to the shift, or changes role on it, when publishing again', () => {
      const conflict = (id: string, ...onShift: [SlotRole, string, string][]) => ({
        type: 'SHIFT_CHANGED' as const,
        shiftKey: id,
        shiftId: id,
        dutyDate: '2026-12-02',
        onShift: onShift.map(([role, memberId, memberName]) => ({ role, memberId, memberName })),
      });
      const drafted = (id: string, on: Partial<Record<SlotRole, string[]>>) =>
        shift({ id, assigned: { CREW_CHIEF: [], DRIVER: [], CREW_MEMBER: [], ...on }, change: 'edited' });

      const lines = conflictLines(
        [
          // Marta covered Ana as the driver, and the supervisor has Ana as the driver and Marta as crew member
          conflict('p-back', ['DRIVER', 'm-marta', 'Marta Silva']),
          conflict('p-both', ['DRIVER', 'm-marta', 'Marta Silva'], ['CREW_MEMBER', 'm-rui', 'Rui Almeida']),
          conflict('p-added', ['DRIVER', 'm-marta', 'Marta Silva']),
          conflict('p-nobody'),
        ],
        [
          drafted('p-back', { DRIVER: ['m-ana'], CREW_MEMBER: ['m-marta'] }),
          drafted('p-both', { DRIVER: ['m-ana'], CREW_MEMBER: ['m-rui'] }),
          drafted('p-added', { DRIVER: ['m-marta'], CREW_MEMBER: ['m-unknown'] }),
          drafted('p-nobody', { DRIVER: ['m-ana'] }),
        ],
        members,
      );

      expect(lines.map((line) => line.problem.replace(/^.* now(: .*\))?\. /, ''))).toEqual([
        'If you publish again, your changes put Ana Costa (Driver) and Marta Silva (Crew member) on it.',
        'If you publish again, your changes take Marta Silva off it and put Ana Costa (Driver) on it.',
        'If you publish again, they stay on it and your changes put a member (Crew member) on it.',
        'If you publish again, your changes put Ana Costa (Driver) on it.',
      ]);
    });

    it('TC-SCRUM-168-02 says when a member has no valid TAS for the shift (RN02)', () => {
      const [line] = conflictLines(
        [
          {
            type: 'INELIGIBLE',
            shiftKey: 'p-1',
            shiftId: 'p-1',
            dutyDate: '2026-12-02',
            memberId: 'm-ana',
            role: 'CREW_CHIEF',
            rules: ['RN02'],
          },
        ],
        shifts,
        members,
      );
      expect(line.problem).toBe(
        "Ana Costa (Crew chief) doesn't have a valid TAS on the day of this shift.",
      );
    });

    it('TC-SCRUM-161-02 says when a driver has no valid licence of the class (RN03), or is past the age limit (RN08)', () => {
      const lines = conflictLines(
        [
          {
            type: 'INELIGIBLE',
            shiftKey: 'p-1',
            shiftId: 'p-1',
            dutyDate: '2026-12-02',
            memberId: 'm-ana',
            role: 'DRIVER',
            rules: ['RN03', 'RN08'],
          },
        ],
        shifts,
        members,
      );
      expect(lines[0].problem).toBe(
        "Ana Costa (Driver) doesn't have a valid driving licence of the class this vehicle needs on the day of this shift. They also can't be scheduled, as they are past the active-roster age limit.",
      );
    });

    it('says when a member would not rest enough between two shifts (RN07, SCRUM-160)', () => {
      const [line] = conflictLines(
        [
          {
            type: 'INELIGIBLE',
            shiftKey: 'p-1',
            shiftId: 'p-1',
            dutyDate: '2026-12-02',
            memberId: 'm-ana',
            role: 'CREW_CHIEF',
            rules: ['RN07'],
          },
        ],
        shifts,
        members,
      );
      expect(line.problem).toBe(
        "Ana Costa (Crew chief) doesn't have enough rest between this shift and another one.",
      );
    });

    it('TC-SCRUM-179-01, -03 says when a volunteer has two nights in a row (RN13) or too long a shift (RN14)', () => {
      const [line] = conflictLines(
        [
          {
            type: 'INELIGIBLE',
            shiftKey: 'p-1',
            shiftId: 'p-1',
            dutyDate: '2026-12-02',
            memberId: 'm-ana',
            role: 'CREW_CHIEF',
            rules: ['RN13', 'RN14'],
          },
        ],
        shifts,
        members,
      );
      expect(line.problem).toBe(
        "Ana Costa (Crew chief) is on a night shift the night before or after, and volunteers can't do two in a row. They also can't be on this shift, as it is too long for a volunteer.",
      );
    });

    it('TC-SCRUM-169-03 says when a member would go over their weekly hours limit (RN12)', () => {
      const [line] = conflictLines(
        [
          {
            type: 'INELIGIBLE',
            shiftKey: 'p-1',
            shiftId: 'p-1',
            dutyDate: '2026-12-02',
            memberId: 'm-ana',
            role: 'CREW_CHIEF',
            rules: ['RN12'],
          },
        ],
        shifts,
        members,
      );
      expect(line.problem).toBe(
        'Ana Costa (Crew chief) would go over their weekly hours limit with this shift.',
      );
    });

    it('falls back to the day when the shift is no longer in the draft', () => {
      const [line] = conflictLines(
        [{ type: 'EMPTY_SHIFT', shiftKey: 'gone', shiftId: 'gone', dutyDate: '2026-12-03' }],
        shifts,
        members,
      );
      expect(line.shift).toBe('Thursday 3 December');
    });
  });

  describe('following the checks', () => {
    let outcome: PublicationOutcome | undefined;

    beforeEach(async () => {
      localStorage.clear();
      signInAs('SUPERVISOR');
      vi.useFakeTimers();
      outcome = undefined;
      await TestBed.configureTestingModule({ providers: testProviders }).compileComponents();
    });

    afterEach(() => {
      http().verify();
      vi.useRealTimers();
      localStorage.clear();
    });

    function start() {
      TestBed.inject(SchedulePublisher)
        .publish({ week: '2026-W49', shifts: [] })
        .subscribe((done) => (outcome = done));
      return http().expectOne('/api/v1/schedule-publications');
    }

    it('asks every second while the members are checked, until the week is published', () => {
      start().flush({ id: 'pub-1', week: '2026-W49', status: 'CHECKING', conflicts: [] });

      vi.advanceTimersByTime(1000);
      http()
        .expectOne('/api/v1/schedule-publications/pub-1')
        .flush({ id: 'pub-1', week: '2026-W49', status: 'CHECKING', conflicts: [] });
      expect(outcome).toBeUndefined();

      vi.advanceTimersByTime(1000);
      http()
        .expectOne('/api/v1/schedule-publications/pub-1')
        .flush({ id: 'pub-1', week: '2026-W49', status: 'PUBLISHED', conflicts: [] });
      expect(outcome).toEqual({ kind: 'published' });

      vi.advanceTimersByTime(5000);
      http().expectNone('/api/v1/schedule-publications/pub-1');
    });

    it('gives the conflicts of a blocked week', () => {
      const conflicts = [
        { type: 'EMPTY_SHIFT', shiftKey: 'new-1', shiftId: 'x', dutyDate: '2026-12-01' },
      ];
      start().flush({ id: 'pub-2', week: '2026-W49', status: 'BLOCKED', conflicts });
      expect(outcome).toEqual({ kind: 'blocked', conflicts });
    });

    it('stops asking after a minute still checking, and says so', () => {
      start().flush({ id: 'pub-3', week: '2026-W49', status: 'CHECKING', conflicts: [] });
      for (let second = 1; second <= 59; second++) {
        vi.advanceTimersByTime(1000);
        http()
          .expectOne('/api/v1/schedule-publications/pub-3')
          .flush({ id: 'pub-3', week: '2026-W49', status: 'CHECKING', conflicts: [] });
      }
      vi.advanceTimersByTime(1000);
      // The request still on its way at a minute is cancelled
      expect(
        http()
          .match('/api/v1/schedule-publications/pub-3')
          .every((request) => request.cancelled),
      ).toBe(true);
      expect(outcome).toEqual({ kind: 'timeout' });
    });

    describe('on a slow network (SCRUM-230)', () => {
      const read = '/api/v1/schedule-publications/pub-4';
      const checking = { id: 'pub-4', week: '2026-W49', status: 'CHECKING', conflicts: [] };
      const conflicts = [{ type: 'EMPTY_SHIFT', shiftKey: 'new-1', shiftId: 'x', dutyDate: '2026-12-01' }];

      beforeEach(() => start().flush(checking));

      it.each([
        { status: 'PUBLISHED', conflicts: [], expected: { kind: 'published' } },
        { status: 'BLOCKED', conflicts, expected: { kind: 'blocked', conflicts } },
      ])('TC-SCRUM-230-02 waits for an answer that takes 3 seconds: $status', ({ expected, ...answer }) => {
        vi.advanceTimersByTime(1000);
        const slow = http().expectOne(read);
        vi.advanceTimersByTime(3000);
        http().expectNone(read); // One question at a time
        expect(slow.cancelled).toBe(false);

        slow.flush({ ...checking, ...answer });
        expect(outcome).toEqual(expected);
      });

      it('TC-SCRUM-230-04 still gives up after 60 seconds, with an answer that never comes', () => {
        vi.advanceTimersByTime(1000);
        const never = http().expectOne(read);
        vi.advanceTimersByTime(58_999);
        expect(outcome).toBeUndefined();

        vi.advanceTimersByTime(1);
        expect(outcome).toEqual({ kind: 'timeout' });
        expect(never.cancelled).toBe(true);
      });

      it('TC-SCRUM-230-05 asks again after an answer that failed, and does not say that nothing was published', () => {
        vi.advanceTimersByTime(1000);
        http().expectOne(read).error(new ProgressEvent('error'));
        expect(outcome).toBeUndefined();

        vi.advanceTimersByTime(1000);
        http().expectOne(read).flush({ ...checking, status: 'PUBLISHED' });
        expect(outcome).toEqual({ kind: 'published' });
      });
    });
  });
});
