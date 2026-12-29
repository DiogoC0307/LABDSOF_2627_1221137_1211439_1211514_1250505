import { TestBed } from '@angular/core/testing';
import { AuthService } from '../auth/auth.service';
import { http, isDraftRequest, signInAs, testProviders } from '../testing/test-support';
import { ScheduleDraftService } from './schedule-draft.service';
import { DraftShift, emptyAssigned } from './schedule-model';
import { SlotRole } from './piquete';
import { PublicationConflict, PublicationRequest, PublishedShift } from './schedule-publication';

const MONDAY = '2026-11-30';
const CREW = { CREW_CHIEF: 1, DRIVER: 0, CREW_MEMBER: 2 };

function published(id: string, dutyDate = '2026-12-01'): DraftShift {
  return {
    id,
    dutyDate,
    start: 8 * 60,
    end: 20 * 60,
    crew: { CREW_CHIEF: 1, DRIVER: 1, CREW_MEMBER: 3 },
    assigned: emptyAssigned(),
    slots: [],
    change: 'published',
  };
}

// Weekly schedule drafts tests
describe('ScheduleDraftService', () => {
  let drafts: ScheduleDraftService;

  beforeEach(() => {
    signInAs('SUPERVISOR');
    TestBed.configureTestingModule({ providers: testProviders });
    drafts = TestBed.inject(ScheduleDraftService);
    drafts.load(MONDAY, [published('a'), published('b')]);
  });

  afterEach(() => localStorage.clear());

  it("never gives someone else who signs in on this device the supervisor's edits", () => {
    drafts.add(MONDAY, '2026-12-02', 20 * 60, 24 * 60, CREW);
    expect(drafts.changes(MONDAY)).toBe(1);

    TestBed.inject(AuthService).session.set({
      token: 'mock.MEMBER',
      memberId: '00000000-0000-4000-8000-000000000001',
      role: 'MEMBER',
      fullName: 'Synthetic Member',
    });
    expect(drafts.week(MONDAY)).toBeUndefined();

    // The member's own view of the week is only what is published.
    drafts.load(MONDAY, [published('a')]);
    expect(drafts.shifts(MONDAY).map((shift) => shift.id)).toEqual(['a']);
    expect(drafts.changes(MONDAY)).toBe(0);
  });

  it('starts a week with no changes, and keeps its edits when it is loaded again', () => {
    expect(drafts.changes(MONDAY)).toBe(0);
    drafts.setNeeded(MONDAY, 'a', 'DRIVER', 2);
    drafts.load(MONDAY, []);

    expect(drafts.shifts(MONDAY).length).toBe(2);
    expect(drafts.changes(MONDAY)).toBe(1);
  });

  it('counts a new shift once, however much it is changed, with the crew it was created with', () => {
    const added = drafts.add(MONDAY, '2026-12-02', 20 * 60, 24 * 60, CREW);
    expect(added.crew).toEqual({ CREW_CHIEF: 1, DRIVER: 0, CREW_MEMBER: 2 });
    drafts.assign(MONDAY, added.id, 'CREW_CHIEF', 'm-ana');
    drafts.setTimes(MONDAY, added.id, 18 * 60, 24 * 60);

    expect(drafts.changes(MONDAY)).toBe(1);
    expect(drafts.shifts(MONDAY).find((shift) => shift.id === added.id)?.change).toBe('new');
  });

  it('counts a published shift once it is edited, and each edited shift once', () => {
    drafts.assign(MONDAY, 'a', 'CREW_CHIEF', 'm-ana');
    drafts.unassign(MONDAY, 'a', 'CREW_CHIEF', 'm-ana');
    drafts.setNeeded(MONDAY, 'b', 'CREW_MEMBER', 4);

    expect(drafts.shifts(MONDAY).map((shift) => shift.change)).toEqual(['edited', 'edited']);
    expect(drafts.changes(MONDAY)).toBe(2);
  });

  it('takes a role off a shift with the people assigned to it', () => {
    drafts.setNeeded(MONDAY, 'a', 'DRIVER', 2);
    drafts.assign(MONDAY, 'a', 'DRIVER', 'm-rui');
    drafts.setNeeded(MONDAY, 'a', 'DRIVER', 0);

    const shift = drafts.shifts(MONDAY).find((each) => each.id === 'a')!;
    expect(shift.crew.DRIVER).toBe(0);
    expect(shift.assigned.DRIVER).toEqual([]);
  });

  it('counts a deleted published shift, but not a deleted new one', () => {
    const added = drafts.add(MONDAY, '2026-12-02', 8 * 60, 20 * 60, CREW);
    drafts.remove(MONDAY, added.id);
    expect(drafts.changes(MONDAY)).toBe(0);

    drafts.remove(MONDAY, 'a');
    expect(drafts.changes(MONDAY)).toBe(1);
    expect(drafts.week(MONDAY)?.deleted).toEqual(['a']);
  });

  it('discards back to the published week', () => {
    drafts.remove(MONDAY, 'a');
    drafts.add(MONDAY, '2026-12-02', 8 * 60, 20 * 60, CREW);
    drafts.discard(MONDAY);
    expect(drafts.changes(MONDAY)).toBe(0);
    expect(drafts.shifts(MONDAY).map((shift) => shift.id)).toEqual(['a', 'b']);
  });

  it('once published, takes the week as the API has it, with no edits left', () => {
    drafts.add(MONDAY, '2026-12-02', 8 * 60, 20 * 60, CREW);
    drafts.remove(MONDAY, 'b');
    drafts.replace(MONDAY, [published('a'), published('c', '2026-12-02')]);

    expect(drafts.changes(MONDAY)).toBe(0);
    expect(drafts.shifts(MONDAY).map((shift) => shift.id)).toEqual(['a', 'c']);
    expect(drafts.week(MONDAY)?.published.map((shift) => shift.id)).toEqual(['a', 'c']);
  });

  it('forgets a week, so it is loaded again from the API', () => {
    drafts.remove(MONDAY, 'a');
    drafts.forget(MONDAY);
    expect(drafts.week(MONDAY)).toBeUndefined();

    drafts.load(MONDAY, [published('a')]);
    expect(drafts.changes(MONDAY)).toBe(0);
  });

  it('keeps each week apart', () => {
    drafts.load('2026-12-07', [published('c', '2026-12-08')]);
    drafts.remove(MONDAY, 'a');

    expect(drafts.changes(MONDAY)).toBe(1);
    expect(drafts.changes('2026-12-07')).toBe(0);
  });
});

/**
 * The draft saved on the server as the supervisor edits it
 */
describe('ScheduleDraftService on the server', () => {
  let drafts: ScheduleDraftService;
  const URL = '/api/v1/schedule-drafts/2026-W49';

  // A saved shift as it was published on the server
  function savedShift(
    key: string,
    id: string | null,
    assigned: { role: SlotRole; memberId: string }[] = [],
  ): PublishedShift {
    return {
      key,
      id,
      dutyDate: '2026-12-01',
      period: 'DAY',
      startsAt: '2026-12-01T08:00:00Z',
      endsAt: '2026-12-01T20:00:00Z',
      crew: [
        { role: 'CREW_CHIEF', count: 1 },
        { role: 'DRIVER', count: 1 },
        { role: 'CREW_MEMBER', count: 3 },
      ],
      assigned,
    };
  }

  function saved(...shifts: PublishedShift[]) {
    return { week: '2026-W49', shifts, updatedAt: '2026-11-25T09:00:00Z' };
  }

  function open() {
    return http().match(isDraftRequest);
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-25T10:00:00Z'));
    signInAs('SUPERVISOR');
    TestBed.configureTestingModule({ providers: testProviders });
    drafts = TestBed.inject(ScheduleDraftService);
  });

  afterEach(() => {
    http().verify();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('TC-SCRUM-65-25 brings back the saved week over the published one, counting what changed', () => {
    drafts.load(
      MONDAY,
      [published('a'), published('b')],
      saved(
        savedShift('a', 'a', [{ role: 'CREW_CHIEF', memberId: 'm-ana' }]),
        savedShift('new-1', null),
      ),
    );

    const shifts = drafts.shifts(MONDAY);
    expect(shifts.map((shift) => [shift.id, shift.change])).toEqual([
      ['a', 'edited'],
      ['new-1', 'new'],
    ]);
    expect(shifts[0].assigned.CREW_CHIEF).toEqual(['m-ana']);
    expect(shifts[1]).toMatchObject({
      start: 8 * 60,
      end: 20 * 60,
      crew: { CREW_CHIEF: 1, DRIVER: 1, CREW_MEMBER: 3 },
    });
    expect(drafts.week(MONDAY)?.deleted).toEqual(['b']);
    expect(drafts.changes(MONDAY)).toBe(3);

    // A new shift never takes the id of one already in the saved week
    expect(drafts.add(MONDAY, '2026-12-02', 8 * 60, 20 * 60, CREW).id).not.toBe('new-1');
    open().forEach((request) => request.flush({}));
  });

  it('leaves out a saved shift that is no longer published; one equal to the published shift is no change', () => {
    drafts.load(MONDAY, [published('a')], saved(savedShift('a', 'a'), savedShift('gone', 'gone')));

    expect(drafts.shifts(MONDAY).map((shift) => [shift.id, shift.change])).toEqual([
      ['a', 'published'],
    ]);
    expect(drafts.changes(MONDAY)).toBe(0);
  });

  it('saves each edit, one request at a time and always the week as it now is', () => {
    drafts.load(MONDAY, [published('a')], null);
    drafts.assign(MONDAY, 'a', 'CREW_CHIEF', 'm-ana');
    drafts.assign(MONDAY, 'a', 'DRIVER', 'm-rui');
    drafts.assign(MONDAY, 'a', 'CREW_MEMBER', 'm-joao');

    const first = open();
    expect(first.length).toBe(1);
    expect(first[0].request.method).toBe('PUT');
    expect(first[0].request.url).toBe(URL);
    expect(first[0].request.body.shifts[0].assigned).toEqual([
      { role: 'CREW_CHIEF', memberId: 'm-ana' },
    ]);
    first[0].flush({});

    const second = open();
    expect(second.length).toBe(1);
    expect(second[0].request.body.shifts[0].assigned).toEqual([
      { role: 'CREW_CHIEF', memberId: 'm-ana' },
      { role: 'DRIVER', memberId: 'm-rui' },
      { role: 'CREW_MEMBER', memberId: 'm-joao' },
    ]);
    second[0].flush({});
    expect(open().length).toBe(0);
  });

  it('TC-SCRUM-170-01 discards the draft on the server with "Discard changes", and when nothing is changed any more', () => {
    drafts.load(MONDAY, [published('a')], null);
    drafts.remove(MONDAY, 'a');
    open()[0].flush({});
    drafts.discard(MONDAY);
    const discard = open();
    expect(discard.map((request) => request.request.method)).toEqual(['DELETE']);
    expect(discard[0].request.url).toBe(URL);
    discard[0].flush(null, { status: 204, statusText: 'No Content' });

    // A new shift deleted again is no change: the draft goes too
    const added = drafts.add(MONDAY, '2026-12-02', 8 * 60, 20 * 60, CREW);
    open()[0].flush({});
    drafts.remove(MONDAY, added.id);
    const gone = open();
    expect(gone.map((request) => request.request.method)).toEqual(['DELETE']);
    gone[0].flush(null, { status: 204, statusText: 'No Content' });
  });

  it('never saves a week loaded without its saved draft (offline, or a member), so it never overwrites it', () => {
    drafts.load(MONDAY, [published('a')]);
    drafts.remove(MONDAY, 'a');
    expect(open().length).toBe(0);
  });

  it('says so when a change could not be saved, until one is', () => {
    drafts.load(MONDAY, [published('a')], null);
    drafts.remove(MONDAY, 'a');
    open()[0].flush('', { status: 503, statusText: 'Service Unavailable' });
    expect(drafts.saveFailed()).toBe(true);
    expect(drafts.changes(MONDAY)).toBe(1);

    drafts.add(MONDAY, '2026-12-02', 8 * 60, 20 * 60, CREW);
    open()[0].flush({});
    expect(drafts.saveFailed()).toBe(false);
  });

  it('once published, removes the draft on the server after the save still on its way', () => {
    drafts.load(MONDAY, [published('a')], null);
    drafts.remove(MONDAY, 'a');
    let done = false;
    drafts.published(MONDAY).subscribe(() => (done = true));

    const save = open();
    expect(save.map((request) => request.request.method)).toEqual(['PUT']);
    save[0].flush({});
    expect(done).toBe(false);

    const discard = open();
    expect(discard.map((request) => request.request.method)).toEqual(['DELETE']);
    discard[0].flush(null, { status: 204, statusText: 'No Content' });
    expect(done).toBe(true);
  });

  it('keeps the edits when the published week is read again, with its slots as they now are', () => {
    drafts.load(MONDAY, [published('a'), published('b')], null);
    drafts.setNeeded(MONDAY, 'a', 'DRIVER', 2);
    open()[0].flush({});

    const confirmed: DraftShift = {
      ...published('a'),
      slots: [{ id: 's1', role: 'DRIVER', status: 'FILLED', presenceStatus: 'COMING' }],
    };
    drafts.refresh(MONDAY, [confirmed, published('b')]);

    const a = drafts.shifts(MONDAY).find((shift) => shift.id === 'a')!;
    expect(a.crew.DRIVER).toBe(2);
    expect(a.slots[0].presenceStatus).toBe('COMING');
    expect(drafts.changes(MONDAY)).toBe(1);
    expect(open().length).toBe(0);
  });

  describe('when someone accepts a cover or a swap meanwhile (SCRUM-202)', () => {
    // A published shift with these people on it, in a crew of 1 chief, 1 driver and 3 crew members
    function onShift(id: string, on: Partial<Record<SlotRole, string[]>>): DraftShift {
      return { ...published(id), assigned: { ...emptyAssigned(), ...on } };
    }

    function changed(shiftId: string, ...on: [SlotRole, string][]): PublicationConflict {
      return {
        type: 'SHIFT_CHANGED',
        shiftKey: shiftId,
        shiftId,
        dutyDate: '2026-12-01',
        onShift: on.map(([role, memberId]) => ({ role, memberId, memberName: `Synthetic ${memberId}` })),
      };
    }

    function shift(id: string): DraftShift {
      return drafts.shifts(MONDAY).find((each) => each.id === id)!;
    }

    // The week as it was last sent to the server
    function lastSaved(): PublicationRequest {
      let body: PublicationRequest | null = null;
      for (let sent = open(); sent.length > 0; sent = open()) {
        sent.forEach((request) => {
          body = request.request.body;
          request.flush({});
        });
      }
      return body!;
    }

    it('TC-SCRUM-202-01, -02 shows who is on the shifts not changed, and one published meanwhile', () => {
      drafts.load(MONDAY, [onShift('a', { DRIVER: ['m-rui'] }), onShift('b', { DRIVER: ['m-ana'] })], null);
      drafts.setNeeded(MONDAY, 'b', 'CREW_MEMBER', 2);
      lastSaved();

      drafts.refresh(MONDAY, [
        onShift('a', { DRIVER: ['m-marta'] }),
        onShift('b', { DRIVER: ['m-joao'] }),
        onShift('c', { DRIVER: ['m-ines'] }),
      ]);

      expect(drafts.shifts(MONDAY).map((each) => [each.id, each.change, each.assigned.DRIVER])).toEqual([
        ['a', 'published', ['m-marta']],
        ['b', 'edited', ['m-ana']], // Theirs, and the API says it changed when they publish
        ['c', 'published', ['m-ines']],
      ]);
      expect(drafts.week(MONDAY)?.seen).toEqual({
        a: [{ role: 'DRIVER', memberId: 'm-marta' }],
        b: [{ role: 'DRIVER', memberId: 'm-ana' }],
        c: [{ role: 'DRIVER', memberId: 'm-ines' }],
      });
      expect(drafts.changes(MONDAY)).toBe(1);
    });

    it('leaves out a shift no longer published, and never brings back one the supervisor deleted', () => {
      drafts.load(MONDAY, [published('a'), published('b'), published('c')], null);
      drafts.remove(MONDAY, 'b');
      drafts.setNeeded(MONDAY, 'c', 'DRIVER', 2);
      lastSaved();

      drafts.refresh(MONDAY, [published('b'), published('c')]);
      expect(drafts.shifts(MONDAY).map((each) => each.id)).toEqual(['c']);
      expect(drafts.week(MONDAY)?.deleted).toEqual(['b']);
    });

    it('a new shift published after the page stopped waiting is that shift, not a second one', () => {
      drafts.load(MONDAY, [onShift('a', { DRIVER: ['m-rui'] }), onShift('b', {}), onShift('gone', {})], null);
      drafts.remove(MONDAY, 'gone');
      const added = drafts.add(MONDAY, '2026-12-02', 8 * 60, 20 * 60, { CREW_CHIEF: 0, DRIVER: 1, CREW_MEMBER: 0 });
      drafts.assign(MONDAY, added.id, 'DRIVER', 'm-ines');
      drafts.assign(MONDAY, 'a', 'CREW_CHIEF', 'm-carlos');
      drafts.setNeeded(MONDAY, 'b', 'DRIVER', 2);
      lastSaved();

      // The publication ended after the wait: the new shift has an id now, a is as the supervisor had it, one is deleted
      drafts.refresh(MONDAY, [
        onShift('a', { CREW_CHIEF: ['m-carlos'], DRIVER: ['m-rui'] }),
        onShift('b', {}),
        { ...shift(added.id), id: 'c', change: 'published' },
      ]);

      expect(drafts.shifts(MONDAY).map((each) => [each.id, each.change])).toEqual([
        ['a', 'published'],
        ['b', 'edited'],
        ['c', 'published'],
      ]);
      expect(drafts.changes(MONDAY)).toBe(1); // Only b
    });

    it('TC-SCRUM-202-03 saves who the supervisor saw with the draft, and reads it back', () => {
      drafts.load(MONDAY, [onShift('a', { DRIVER: ['m-rui'] }), onShift('b', { DRIVER: ['m-ana'] })], null);
      drafts.assign(MONDAY, 'a', 'CREW_CHIEF', 'm-carlos');
      drafts.remove(MONDAY, 'b');
      const sent = lastSaved();
      const seen = [
        { shiftId: 'a', assigned: [{ role: 'DRIVER', memberId: 'm-rui' }] },
        { shiftId: 'b', assigned: [{ role: 'DRIVER', memberId: 'm-ana' }] },
      ];
      expect(sent.seen).toEqual(seen);

      // Opened again on another device, after Marta accepted Rui's cover
      drafts.forget(MONDAY);
      drafts.load(MONDAY, [onShift('a', { DRIVER: ['m-marta'] }), onShift('b', { DRIVER: ['m-ana'] })], {
        ...sent,
        updatedAt: '2026-11-25T09:00:00Z',
      });
      expect(shift('a').assigned).toMatchObject({ CREW_CHIEF: ['m-carlos'], DRIVER: ['m-rui'] });
      drafts.setNeeded(MONDAY, 'a', 'CREW_MEMBER', 2);
      expect(lastSaved().seen).toEqual(seen); // Not Marta: the supervisor was not told of her yet
    });

    it('TC-SCRUM-202-03 once shown, who accepted is on the changed shift with the edits, and the draft is saved', () => {
      drafts.load(MONDAY, [onShift('a', { DRIVER: ['m-rui'], CREW_MEMBER: ['m-pedro', 'm-ines'] })], null);
      drafts.assign(MONDAY, 'a', 'CREW_CHIEF', 'm-carlos');
      drafts.unassign(MONDAY, 'a', 'CREW_MEMBER', 'm-ines');
      lastSaved();

      drafts.sawChanges(MONDAY, [
        changed('a', ['DRIVER', 'm-marta'], ['CREW_MEMBER', 'm-pedro'], ['CREW_MEMBER', 'm-ines']),
      ]);

      // Carlos added and Inês taken off by the supervisor; Marta instead of Rui by the cover
      expect(shift('a').assigned).toEqual({
        CREW_CHIEF: ['m-carlos'],
        DRIVER: ['m-marta'],
        CREW_MEMBER: ['m-pedro'],
      });
      expect(shift('a').change).toBe('edited');
      expect(lastSaved().seen).toEqual([
        {
          shiftId: 'a',
          assigned: [
            { role: 'DRIVER', memberId: 'm-marta' },
            { role: 'CREW_MEMBER', memberId: 'm-pedro' },
            { role: 'CREW_MEMBER', memberId: 'm-ines' },
          ],
        },
      ]);
    });

    it('TC-SCRUM-202-05 keeps the people the supervisor chose when who accepted does not fit too', () => {
      drafts.load(MONDAY, [onShift('a', { DRIVER: ['m-rui'] }), onShift('b', { DRIVER: ['m-ana'] })], null);
      // Another driver in Rui's place, and Marta herself in another role
      drafts.unassign(MONDAY, 'a', 'DRIVER', 'm-rui');
      drafts.assign(MONDAY, 'a', 'DRIVER', 'm-joao');
      drafts.assign(MONDAY, 'b', 'CREW_MEMBER', 'm-marta');
      lastSaved();

      drafts.sawChanges(MONDAY, [changed('a', ['DRIVER', 'm-marta']), changed('b', ['DRIVER', 'm-marta'])]);

      expect(shift('a').assigned.DRIVER).toEqual(['m-joao']);
      expect(shift('b').assigned).toMatchObject({ DRIVER: ['m-ana'], CREW_MEMBER: ['m-marta'] });
      const { seen } = lastSaved(); // Marta was shown: publishing again takes her off
      expect(seen).toContainEqual({ shiftId: 'a', assigned: [{ role: 'DRIVER', memberId: 'm-marta' }] });
    });

    it('keeps the slots that require TAS with who accepted', () => {
      const withTas = (memberId: string): DraftShift => ({
        ...onShift('a', { DRIVER: [memberId] }),
        tas: { CREW_CHIEF: 0, DRIVER: 1, CREW_MEMBER: 0 },
        onTas: { ...emptyAssigned(), DRIVER: [memberId] },
      });
      drafts.load(MONDAY, [withTas('m-rui')], null);
      drafts.assign(MONDAY, 'a', 'CREW_CHIEF', 'm-carlos');
      lastSaved();

      const conflict = changed('a', ['DRIVER', 'm-marta']);
      drafts.sawChanges(MONDAY, [{ ...conflict, onShift: [{ ...conflict.onShift![0], requiresTas: true }] }]);
      expect(shift('a').onTas?.DRIVER).toEqual(['m-marta']);
      expect(lastSaved().seen).toEqual([
        { shiftId: 'a', assigned: [{ role: 'DRIVER', memberId: 'm-marta', requiresTas: true }] },
      ]);
    });

    it('a draft saved before SCRUM-202 keeps its people as they are, and is asked about only once', () => {
      drafts.load(
        MONDAY,
        [onShift('a', { DRIVER: ['m-marta'] })],
        saved(savedShift('a', 'a', [{ role: 'DRIVER', memberId: 'm-rui' }])),
      );
      expect(drafts.week(MONDAY)?.seen).toEqual({}); // Not known

      drafts.sawChanges(MONDAY, [changed('a', ['DRIVER', 'm-marta'])]);
      expect(shift('a').assigned.DRIVER).toEqual(['m-rui']);
      expect(lastSaved().seen).toEqual([
        { shiftId: 'a', assigned: [{ role: 'DRIVER', memberId: 'm-marta' }] },
      ]);
    });

    it('a shift deleted in a draft saved before SCRUM-202 stays deleted after another edit', () => {
      const week = [onShift('a', { DRIVER: ['m-rui'] }), onShift('b', { DRIVER: ['m-ana'] })];
      drafts.load(MONDAY, week, saved(savedShift('a', 'a', [{ role: 'DRIVER', memberId: 'm-rui' }])));
      expect(drafts.week(MONDAY)?.deleted).toEqual(['b']);
      drafts.setNeeded(MONDAY, 'a', 'CREW_MEMBER', 2);
      const sent = lastSaved();
      expect(sent.seen).toContainEqual({ shiftId: 'b', assigned: [] }); // Not known: the API asks once

      drafts.forget(MONDAY);
      drafts.load(MONDAY, week, { ...sent, updatedAt: '2026-11-25T09:00:00Z' });
      expect(drafts.week(MONDAY)?.deleted).toEqual(['b']);
    });

    it('other conflicts, or a week that is not loaded, change nothing', () => {
      drafts.sawChanges(MONDAY, [changed('a', ['DRIVER', 'm-marta'])]);
      expect(drafts.week(MONDAY)).toBeUndefined();

      drafts.load(MONDAY, [onShift('a', { DRIVER: ['m-rui'] })], null);
      drafts.sawChanges(MONDAY, [
        { type: 'EMPTY_SHIFT', shiftKey: 'a', shiftId: 'a', dutyDate: '2026-12-01' },
      ]);
      expect(shift('a').assigned.DRIVER).toEqual(['m-rui']);
      expect(open().length).toBe(0);
    });
  });
});
