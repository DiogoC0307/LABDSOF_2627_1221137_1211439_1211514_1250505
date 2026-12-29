import {
  DraftShift,
  ScheduleMember,
  WeekDraft,
  balancedOnTas,
  emptyAssigned,
} from './schedule-model';
import {
  candidates,
  changeCount,
  endAfter,
  freeGaps,
  fromPiquete,
  missingCount,
  missingLabel,
  newShiftRange,
  MAXIMUM_PER_ROLE,
  parseTime,
  rangeLabel,
  readNeeded,
  roleState,
  restoredWeek,
  rolesOf,
  shiftState,
  tasError,
} from './schedule-rules';

const Hour = 60;

function shift(overrides: Partial<DraftShift> = {}): DraftShift {
  return {
    id: 's1',
    dutyDate: '2026-11-26',
    start: 8 * Hour,
    end: 20 * Hour,
    crew: { CREW_CHIEF: 1, DRIVER: 1, CREW_MEMBER: 3 },
    assigned: emptyAssigned(),
    slots: [],
    change: 'published',
    ...overrides,
  };
}

// The Schedule page's rules
describe('schedule-rules', () => {
  const today = '2026-11-25';

  describe('freeGaps', () => {
    it('gives the whole day when it has no shifts', () => {
      expect(freeGaps([])).toEqual([{ from: 0, to: 24 * Hour }]);
    });

    it('finds the free time before, between and after the shifts', () => {
      expect(
        freeGaps([
          { from: 8 * Hour, to: 12 * Hour },
          { from: 15 * Hour, to: 20 * Hour },
        ]),
      ).toEqual([
        { from: 0, to: 8 * Hour },
        { from: 12 * Hour, to: 15 * Hour },
        { from: 20 * Hour, to: 24 * Hour },
      ]);
    });

    it('leaves out free times shorter than 2 hours', () => {
      expect(
        freeGaps([
          { from: 1 * Hour, to: 8 * Hour },
          { from: 9 * Hour + 30, to: 23 * Hour },
        ]),
      ).toEqual([]);
      expect(freeGaps([{ from: 0, to: 22 * Hour }])).toEqual([{ from: 22 * Hour, to: 24 * Hour }]);
    });

    it('counts overlapping and unsorted shifts as one covered time', () => {
      expect(
        freeGaps([
          { from: 10 * Hour, to: 14 * Hour },
          { from: 0, to: 8 * Hour },
          { from: 12 * Hour, to: 18 * Hour },
        ]),
      ).toEqual([
        { from: 8 * Hour, to: 10 * Hour },
        { from: 18 * Hour, to: 24 * Hour },
      ]);
    });
  });

  describe('readNeeded', () => {
    it('keeps digits only, at most the maximum per role, and changes nothing for an empty box or 0', () => {
      expect(readNeeded('3')).toEqual({ shown: '3', count: 3 });
      expect(readNeeded('a2b')).toEqual({ shown: '2', count: 2 });
      expect(readNeeded('07')).toEqual({ shown: '7', count: 7 });
      expect(readNeeded('99')).toEqual({
        shown: String(MAXIMUM_PER_ROLE),
        count: MAXIMUM_PER_ROLE,
      });
      expect(readNeeded('')).toEqual({ shown: '', count: 0 });
      expect(readNeeded('0')).toEqual({ shown: '0', count: 0 });
    });
  });

  describe('parseTime', () => {
    it('reads the ways people write a time', () => {
      for (const text of ['8:30', '08:30', '8.30', '8h30', '830', '0830', ' 8:30 ']) {
        expect(parseTime(text)).toBe(8 * Hour + 30);
      }
      expect(parseTime('8')).toBe(8 * Hour);
      expect(parseTime('8h')).toBe(8 * Hour);
      expect(parseTime('0')).toBe(0);
      expect(parseTime('24:00')).toBe(24 * Hour);
      expect(parseTime('20H')).toBe(20 * Hour);
      expect(parseTime('2030')).toBe(20 * Hour + 30);
      expect(parseTime('20h30h')).toBe(20 * Hour + 30);
    });

    it('ignores the "(next day)" of an end time', () => {
      expect(parseTime('02:00 (next day)')).toBe(2 * Hour);
    });

    it('refuses what is not a time', () => {
      for (const text of [
        '',
        'abc',
        '8:3',
        '8:60',
        '25',
        '24:30',
        '12345',
        '-1',
        '8::30',
        '8:300',
        'h',
        '860',
      ]) {
        expect(parseTime(text)).toBeNull();
      }
    });
  });

  describe('endAfter', () => {
    it('keeps an end later than the start on the same day', () => {
      expect(endAfter(8 * Hour, 20 * Hour + 30)).toBe(20 * Hour + 30);
    });

    it('moves an end at or before the start to the next day', () => {
      expect(endAfter(20 * Hour, 8 * Hour)).toBe(32 * Hour);
      expect(endAfter(8 * Hour, 8 * Hour)).toBe(32 * Hour);
    });
  });

  describe('newShiftRange', () => {
    it('makes a day shift, 08:00 to 20:00, on an empty day', () => {
      expect(newShiftRange({ from: 0, to: 24 * Hour })).toEqual({ from: 8 * Hour, to: 20 * Hour });
    });

    it('fills a gap of 12 hours or less, and cuts a longer one at 12 hours from its start', () => {
      expect(newShiftRange({ from: 20 * Hour, to: 24 * Hour })).toEqual({
        from: 20 * Hour,
        to: 24 * Hour,
      });
      expect(newShiftRange({ from: 0, to: 20 * Hour })).toEqual({ from: 0, to: 12 * Hour });
    });
  });

  describe('shiftState', () => {
    it('is past for a shift on a day before today, whoever is on it', () => {
      expect(shiftState(shift({ dutyDate: '2026-11-24' }), today)).toBe('past');
    });

    it('is short while a role is missing someone, and full when every role has its people', () => {
      expect(shiftState(shift(), today)).toBe('short');
      const full = shift({
        crew: { CREW_CHIEF: 1, DRIVER: 1, CREW_MEMBER: 1 },
        assigned: { CREW_CHIEF: ['a'], DRIVER: ['b'], CREW_MEMBER: ['c'] },
      });
      expect(shiftState(full, today)).toBe('full');
      expect(shiftState({ ...full, dutyDate: today }, today)).toBe('full');
    });

    it('counts the missing people per role, so a spare driver does not cover a crew chief', () => {
      const spare = shift({
        crew: { CREW_CHIEF: 1, DRIVER: 1, CREW_MEMBER: 0 },
        assigned: { CREW_CHIEF: [], DRIVER: ['b', 'c'], CREW_MEMBER: [] },
      });
      expect(missingCount(spare)).toBe(1);
      expect(shiftState(spare, today)).toBe('short');
      expect(missingLabel(spare)).toBe('Needs 1 crew chief');
    });

    it('says which roles a short shift still needs, and how many of each (TC-SCRUM-65-03)', () => {
      const noDriver = shift({
        crew: { CREW_CHIEF: 1, DRIVER: 1, CREW_MEMBER: 3 },
        assigned: { CREW_CHIEF: ['a'], DRIVER: [], CREW_MEMBER: ['c'] },
      });
      expect(missingLabel(noDriver)).toBe('Needs 1 driver, 2 crew members');
    });

    it('is short for a shift with no roles yet, though nobody is missing', () => {
      expect(shiftState(shift({ crew: { CREW_CHIEF: 0, DRIVER: 0, CREW_MEMBER: 0 } }), today)).toBe(
        'short',
      );
    });

    it('lists the roles a shift needs, in order', () => {
      expect(rolesOf({ CREW_CHIEF: 0, DRIVER: 2, CREW_MEMBER: 1 })).toEqual([
        'DRIVER',
        'CREW_MEMBER',
      ]);
      expect(rolesOf({ CREW_CHIEF: 0, DRIVER: 0, CREW_MEMBER: 0 })).toEqual([]);
    });

    it('names a role full or short', () => {
      expect(roleState(2, 2)).toBe('full');
      expect(roleState(3, 2)).toBe('short');
    });
  });

  describe('candidates', () => {
    const members: ScheduleMember[] = [
      { id: 'ana', name: 'Ana Costa', roles: ['CREW_CHIEF', 'CREW_MEMBER'] },
      { id: 'rui', name: 'Rui Almeida', roles: ['DRIVER'] },
      { id: 'joao', name: 'João Pereira', roles: ['CREW_CHIEF'] },
      { id: 'marta', name: 'Marta Silva', roles: ['CREW_CHIEF'] },
    ];
    const everyone = new Set(members.map((member) => member.id));

    it('keeps only members who can fill the role, with all their functions', () => {
      const list = candidates(shift(), 'DRIVER', members, [], everyone);
      expect(list.map((each) => each.member.name)).toEqual(['Rui Almeida']);
      expect(candidates(shift(), 'CREW_MEMBER', members, [], everyone)[0].functions).toBe(
        'Crew chief · Crew member',
      );
    });

    it('offers only the members the eligibility worker found ELIGIBLE (SCRUM-171)', () => {
      const names = candidates(shift(), 'CREW_CHIEF', members, [], new Set(['ana', 'marta'])).map(
        (each) => each.member.id,
      );
      expect(names).toEqual(['ana', 'marta']);
      expect(candidates(shift(), 'CREW_CHIEF', members, [], new Set())).toEqual([]);
    });

    it('leaves out members already on this shift, in any role', () => {
      const onIt = shift({ assigned: { ...emptyAssigned(), CREW_MEMBER: ['ana'] } });
      const names = candidates(onIt, 'CREW_CHIEF', members, [onIt], everyone).map(
        (each) => each.member.id,
      );
      expect(names).toEqual(['joao', 'marta']);
    });

    it('says when a member is on another shift that day, with its times', () => {
      const morning = shift({
        id: 'm',
        start: 0,
        end: 8 * Hour,
        assigned: { ...emptyAssigned(), CREW_CHIEF: ['marta'] },
      });
      const list = candidates(shift(), 'CREW_CHIEF', members, [morning, shift()], everyone);
      expect(list.find((each) => each.member.id === 'marta')?.alreadyOn).toBe('00:00 – 08:00');
      expect(list.find((each) => each.member.id === 'ana')?.alreadyOn).toBeNull();
    });
  });

  describe('changeCount', () => {
    it('is 0 for a week not loaded or as published', () => {
      expect(changeCount(undefined)).toBe(0);
      const published = [shift()];
      expect(changeCount({ published, shifts: published, deleted: [] })).toBe(0);
    });

    it('counts new and edited shifts, and published shifts deleted', () => {
      const draft: WeekDraft = {
        published: [shift({ id: 'a' }), shift({ id: 'b' }), shift({ id: 'c' })],
        shifts: [
          shift({ id: 'a', change: 'edited' }),
          shift({ id: 'b' }),
          shift({ id: 'new-1', change: 'new' }),
        ],
        deleted: ['c'],
      };
      expect(changeCount(draft)).toBe(3);
    });
  });

  describe('fromPiquete', () => {
    it('reads a night shift as ending the next day, and its crew from its slots', () => {
      const night = fromPiquete({
        id: 'p1',
        dutyDate: '2026-11-26',
        startsAt: '2026-11-26T20:00:00Z',
        endsAt: '2026-11-27T08:00:00Z',
        minimumCrew: 2,
        slots: [
          { id: 'x', role: 'DRIVER', status: 'PENDING' },
          { id: 'y', role: 'CREW_MEMBER', status: 'PENDING' },
        ],
      })!;
      expect(night.start).toBe(20 * Hour);
      expect(night.end).toBe(32 * Hour);
      expect(rangeLabel(night.start, night.end)).toBe('20:00 – 08:00');
      expect(night.crew).toEqual({ CREW_CHIEF: 0, DRIVER: 1, CREW_MEMBER: 1 });
      expect(night.change).toBe('published');
    });

    it('gives a shift from before roles its minimum crew as crew members, and skips one with no times', () => {
      const before = fromPiquete({
        id: 'p2',
        dutyDate: '2026-11-26',
        startsAt: '2026-11-26T08:00:00Z',
        endsAt: '2026-11-26T20:00:00Z',
        minimumCrew: 4,
        slots: [{ id: 'x', role: 'CREW_MEMBER', status: 'PENDING' }],
      })!;
      expect(before.crew.CREW_MEMBER).toBe(4);
      expect(fromPiquete({ id: 'p3', dutyDate: '2026-11-26', slots: [] })).toBeNull();
    });
  });

  describe('TAS (SCRUM-168)', () => {
    it('TC-SCRUM-168-07 with TAS is 1 to the number the role needs', () => {
      expect(tasError(2, 1)).toBeNull();
      expect(tasError(2, 2)).toBeNull();
      expect(tasError(2, 3)).toBe("With TAS can't be more than the 2 needed.");
      expect(tasError(2, 0)).toBe('At least 1 needs a TAS. Turn Requires TAS off if none do.');
    });

    it('reads which slots require TAS, and who is on them, from the API', () => {
      const published = fromPiquete({
        id: 'p1',
        dutyDate: '2026-11-26',
        startsAt: '2026-11-26T08:00:00Z',
        endsAt: '2026-11-26T20:00:00Z',
        minimumCrew: 3,
        slots: [
          { id: 'a', role: 'DRIVER', requiresTas: true, status: 'FILLED', memberId: 'm-rui' },
          { id: 'b', role: 'DRIVER', requiresTas: false, status: 'FILLED', memberId: 'm-joao' },
          { id: 'c', role: 'CREW_MEMBER', status: 'OPEN' },
        ],
      })!;
      expect(published.crew).toEqual({ CREW_CHIEF: 0, DRIVER: 2, CREW_MEMBER: 1 });
      expect(published.tas).toEqual({ CREW_CHIEF: 0, DRIVER: 1, CREW_MEMBER: 0 });
      expect(published.assigned.DRIVER).toEqual(['m-rui', 'm-joao']);
      expect(published.onTas?.DRIVER).toEqual(['m-rui']);
    });

    it('reads a saved role sent as two entries, and a different TAS is an edit', () => {
      const published = shift({ id: 'p1', crew: { CREW_CHIEF: 0, DRIVER: 2, CREW_MEMBER: 0 } });
      const saved = {
        key: 'p1',
        id: 'p1',
        dutyDate: '2026-11-26',
        period: 'DAY' as const,
        startsAt: '2026-11-26T08:00:00Z',
        endsAt: '2026-11-26T20:00:00Z',
        crew: [
          { role: 'DRIVER' as const, count: 1, requiresTas: true },
          { role: 'DRIVER' as const, count: 1 },
        ],
        assigned: [{ role: 'DRIVER' as const, memberId: 'm-rui', requiresTas: true }],
      };
      const [restored] = restoredWeek([published], [saved], '2026-11-25').shifts;
      expect(restored.crew.DRIVER).toBe(2);
      expect(restored.tas?.DRIVER).toBe(1);
      expect(restored.onTas?.DRIVER).toEqual(['m-rui']);
      expect(restored.change).toBe('edited');
    });

    it('keeps everyone on the role when the number with TAS changes, moving only who no longer fits', () => {
      // 3 drivers, all on the role: 1 with TAS becomes 2, then all of them, then none
      expect(balancedOnTas(['a', 'b', 'c'], ['a'], 3, 1)).toEqual(['a']);
      expect(balancedOnTas(['a', 'b', 'c'], ['a'], 3, 3)).toEqual(['a', 'b', 'c']);
      expect(balancedOnTas(['a', 'b'], ['a', 'b'], 3, 1)).toEqual(['a']);
      expect(balancedOnTas(['a', 'b'], ['a'], 3, 0)).toEqual([]);
      // 2 of 3 without TAS when only 1 is left without it: one of them now needs a TAS
      expect(balancedOnTas(['a', 'b'], [], 3, 2)).toEqual(['b']);
    });
  });

  describe('restoredWeek and who the supervisor saw (SCRUM-202)', () => {
    const driver = (memberId: string) => ({ ...emptyAssigned(), DRIVER: [memberId] });
    const on = (memberId: string) => [{ role: 'DRIVER' as const, memberId }];
    const saved = (id: string, memberId: string, drivers = 1) => ({
      key: id,
      id,
      dutyDate: '2026-11-26',
      period: 'DAY' as const,
      startsAt: '2026-11-26T08:00:00Z',
      endsAt: '2026-11-26T20:00:00Z',
      crew: [{ role: 'DRIVER' as const, count: drivers }],
      assigned: on(memberId),
    });
    const crew = { CREW_CHIEF: 0, DRIVER: 1, CREW_MEMBER: 0 };
    // Marta accepted Rui's cover on both shifts after the draft was saved
    const published = ['a', 'b'].map((id) => shift({ id, crew, assigned: driver('m-marta') }));
    const seen = ['a', 'b'].map((shiftId) => ({ shiftId, assigned: on('m-rui') }));

    it('TC-SCRUM-202-01 a shift they did not change is as published now; one they changed keeps their edits', () => {
      const week = restoredWeek(published, [saved('a', 'm-rui'), saved('b', 'm-rui', 2)], '2026-11-25', seen);
      expect(week.shifts.map((each) => [each.id, each.change, each.assigned.DRIVER])).toEqual([
        ['a', 'published', ['m-marta']],
        ['b', 'edited', ['m-rui']],
      ]);
      expect(week.deleted).toEqual([]);
    });

    it('a shift published after the draft was saved is not one they deleted', () => {
      const week = restoredWeek([...published, shift({ id: 'c' })], [saved('a', 'm-rui')], '2026-11-25', seen);
      expect(week.shifts.map((each) => [each.id, each.change])).toEqual([
        ['a', 'published'],
        ['c', 'published'],
      ]);
      expect(week.deleted).toEqual(['b']);
    });

    it('a new shift of the draft that was published meanwhile is not there twice', () => {
      const sent = { ...saved('new-1', 'm-ana'), id: null };
      const other = { ...saved('new-2', 'm-ines'), id: null };
      const week = restoredWeek(
        [...published, shift({ id: 'c', crew, assigned: driver('m-ana') })],
        [saved('a', 'm-rui'), saved('b', 'm-rui'), sent, other],
        '2026-11-25',
        seen,
      );
      expect(week.shifts.map((each) => [each.id, each.change])).toEqual([
        ['a', 'published'],
        ['b', 'published'],
        ['new-2', 'new'],
        ['c', 'published'],
      ]);
    });

    it('a draft saved before SCRUM-202 does not say who they saw: another person on a shift is still an edit', () => {
      const week = restoredWeek([...published, shift({ id: 'c' })], [saved('a', 'm-rui')], '2026-11-25');
      expect(week.shifts.map((each) => [each.id, each.change, each.assigned.DRIVER])).toEqual([
        ['a', 'edited', ['m-rui']],
      ]);
      expect(week.deleted).toEqual(['b', 'c']);
    });
  });

  describe('Licence class (SCRUM-161)', () => {
    it('TC-SCRUM-161-07 reads the licence class the Driver role needs from the API', () => {
      const published = fromPiquete({
        id: 'p1',
        dutyDate: '2026-11-26',
        startsAt: '2026-11-26T08:00:00Z',
        endsAt: '2026-11-26T20:00:00Z',
        minimumCrew: 1,
        slots: [{ id: 'a', role: 'DRIVER', status: 'OPEN' }],
        driverLicenceClass: 'C',
      })!;
      expect(published.licence).toBe('C');
    });

    it('restores the saved licence class, and a different one is an edit', () => {
      const published = shift({ id: 'p1', crew: { CREW_CHIEF: 0, DRIVER: 1, CREW_MEMBER: 0 } });
      const saved = {
        key: 'p1',
        id: 'p1',
        dutyDate: '2026-11-26',
        period: 'DAY' as const,
        startsAt: '2026-11-26T08:00:00Z',
        endsAt: '2026-11-26T20:00:00Z',
        crew: [{ role: 'DRIVER' as const, count: 1 }],
        assigned: [],
      };
      const [same] = restoredWeek([published], [saved], '2026-11-25').shifts;
      expect(same.change).toBe('published');
      const [restored] = restoredWeek([published], [{ ...saved, driverLicenceClass: 'C' as const }], '2026-11-25')
        .shifts;
      expect(restored.licence).toBe('C');
      expect(restored.change).toBe('edited');
    });
  });
});
