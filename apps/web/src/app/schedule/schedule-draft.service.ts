import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { isoWeek, todayInLisbon } from './iso-week';
import { LicenceClass, SLOT_ROLES, SlotRole } from './piquete';
import { SavedDraft, ScheduleDraftApi } from './schedule-draft-api';
import {
  AssignedMember,
  PublicationConflict,
  PublicationRequest,
  SeenByShift,
  assignedTo,
  publicationRequest,
} from './schedule-publication';
import { changeCount, restoredWeek, sameShift, withShown } from './schedule-rules';
import {
  Crew,
  DraftShift,
  WeekDraft,
  balancedOnTas,
  emptyAssigned,
  emptyCrew,
  onTasOf,
  tasOf,
} from './schedule-model';

/**
 * Saving one week's draft on the server 
 * 
 * One request at a time, so they arrive in order
 */
interface SaveQueue {
  sending: boolean;
  next: PublicationRequest | null | undefined; // The week to save, null to discard it, undefined when all is sent
  idle: (() => void)[]; // Waiting for everything to be sent
}

/**
 * A week and who the supervisor has seen on each published shift, by the shift's id (SCRUM-202)
 *
 * On a shift they did not change, it is who the page shows; on one they changed or deleted, who was on it then. The API
 * compares it with who is on the shift when the week is published, so nobody who accepted meanwhile is taken off unseen.
 */
interface SeenWeek extends WeekDraft {
  seen: SeenByShift;
}

/**
 * The supervisor's edits, week by week, until the week is published
 *
 * Each edit is saved on the server, so the week is there again after a reload or on another device. A
 * week's edits stay when the supervisor looks at another week. 
 * 
 * They belong to whoever made them. Someone else who signs in on this device never sees them.
 */
@Injectable({ providedIn: 'root' })
export class ScheduleDraftService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ScheduleDraftApi);
  private readonly owner = computed(() => this.auth.session()?.memberId ?? null);

  private readonly store = signal<{ owner: string | null; weeks: Record<string, SeenWeek> }>({
    owner: null,
    weeks: {},
  });
  private readonly weeks = computed(() =>
    this.store().owner === this.owner() ? this.store().weeks : {},
  );
  private lastNew = 0;

  // The weeks whose edits are saved on the server, by owner and Monday
  private readonly queues = new Map<string, SaveQueue>();

  // If the last changed could not be saved, the next one tries again
  readonly saveFailed = signal(false);

  // Get the week for a given monday
  week(monday: string): SeenWeek | undefined {
    return this.weeks()[monday];
  }

  // Get shifts for a given monday
  shifts(monday: string): DraftShift[] {
    return this.weeks()[monday]?.shifts ?? [];
  }

  // Get the number of changes for a given monday
  changes(monday: string): number {
    return changeCount(this.weeks()[monday]);
  }

  /**
   * Loads the week for a given monday: the published shifts, with the supervisor's saved draft over them.
   *
   * saved is null when the supervisor has no draft of the week, and left out when it is not known (offline, or for a
   * member): then the week's edits are not saved on the server.
   */
  load(
    monday: string,
    published: DraftShift[],
    saved?: (SavedDraft & Pick<PublicationRequest, 'seen'>) | null,
  ): void {
    if (this.weeks()[monday]) {
      // If week already exists in draft, don't overwrite and keep its edits.
      return;
    }

    this.set(
      monday,
      saved
        ? restoredWeek(published, saved.shifts, todayInLisbon(), saved.seen)
        : { published, shifts: published, deleted: [] },
      Object.fromEntries((saved?.seen ?? []).map((shift) => [shift.shiftId, shift.assigned])),
    );
    if (saved === undefined) {
      this.queues.delete(this.queueKey(monday));
    } else {
      this.queue(monday);
    }
  }

  /**
   * A new shift on a day, with the crew chosen in the Add shift dialog and nobody on it~
   *
   * licence is the class its drivers need (SCRUM-161), null for "Not required".
   */
  add(
    monday: string,
    dutyDate: string,
    start: number,
    end: number,
    crew: Crew,
    tas: Crew = emptyCrew(),
    licence: LicenceClass | null = null,
  ): DraftShift {
    // A shift of a saved draft may already have the next id
    const taken = new Set(this.shifts(monday).map((each) => each.id));
    let id = `new-${++this.lastNew}`;
    while (taken.has(id)) {
      id = `new-${++this.lastNew}`;
    }

    const shift: DraftShift = {
      id,
      dutyDate,
      start,
      end,
      crew: { ...crew },
      assigned: emptyAssigned(),
      tas: { ...tas }, // How many of each role need a valid TAS
      onTas: emptyAssigned(),
      ...(licence && crew.DRIVER > 0 ? { licence } : {}),
      slots: [],
      change: 'new',
    };

    this.edit(monday, (draft) => ({ ...draft, shifts: [...draft.shifts, shift] }));
    return shift;
  }

  /**
   * Sets the start and end times for a shift.
   */
  setTimes(monday: string, id: string, start: number, end: number): void {
    this.update(monday, id, (shift) => ({ ...shift, start, end }));
  }

  /**
   * How many people a role needs; 0 takes the role off the shift, with the people assigned to it and its TAS, and for
   * the Driver role the licence class it needs
   */
  setNeeded(monday: string, id: string, role: SlotRole, count: number): void {
    this.update(monday, id, (shift) => ({
      ...shift,
      crew: { ...shift.crew, [role]: count },
      assigned: count > 0 ? shift.assigned : { ...shift.assigned, [role]: [] },
      tas: { ...emptyCrew(), ...shift.tas, [role]: count > 0 ? tasOf(shift, role) : 0 },
      onTas: { ...emptyAssigned(), ...shift.onTas, [role]: count > 0 ? onTasOf(shift, role) : [] },
      ...(role === 'DRIVER' && count <= 0 ? { licence: undefined } : {}),
    }));
  }

  /**
   * The licence class the shift's drivers need (RN03, SCRUM-161); null is "Not required"
   */
  setLicence(monday: string, id: string, licence: LicenceClass | null): void {
    this.update(monday, id, (shift) => ({ ...shift, licence }));
  }

  /**
   * How many of a role's people need a valid TAS
   * 
   * 0 is "Requires TAS" off
   */
  setTas(monday: string, id: string, role: SlotRole, count: number): void {
    this.update(monday, id, (shift) => {
      const tas = Math.max(0, Math.min(count, shift.crew[role]));
      return {
        ...shift,
        tas: { ...emptyCrew(), ...shift.tas, [role]: tas },
        onTas: {
          ...emptyAssigned(),
          ...shift.onTas,
          [role]: balancedOnTas(shift.assigned[role], onTasOf(shift, role), shift.crew[role], tas),
        },
      };
    });
  }

  /** 
   * Puts a member on the role, with requiresTas on one of its slots that require TAS. 
   */
  assign(monday: string, id: string, role: SlotRole, memberId: string, requiresTas = false): void {
    this.update(monday, id, (shift) => ({
      ...shift,
      assigned: { ...shift.assigned, [role]: [...shift.assigned[role], memberId] },
      ...(requiresTas
        ? { onTas: { ...emptyAssigned(), ...shift.onTas, [role]: [...onTasOf(shift, role), memberId] } }
        : {}),
    }));
  }

  unassign(monday: string, id: string, role: SlotRole, memberId: string): void {
    this.update(monday, id, (shift) => ({
      ...shift,
      assigned: {
        ...shift.assigned,
        [role]: shift.assigned[role].filter((each) => each !== memberId),
      },
      ...(shift.onTas
        ? { onTas: { ...shift.onTas, [role]: onTasOf(shift, role).filter((each) => each !== memberId) } }
        : {}),
    }));
  }

  /** Removes a shift from schedule */
  remove(monday: string, id: string): void {
    this.edit(monday, (draft) => {
      // Removes shift if it's in the schedule draft
      if (!draft.shifts.some((each) => each.id === id)) {
        // If shift isn't found in the draft return unchanged draft
        return draft;
      }

      // Removes shift if it's in the published schedule
      const wasPublished = draft.published.some((each) => each.id === id);
      return {
        ...draft,
        shifts: draft.shifts.filter((each) => each.id !== id),
        deleted: wasPublished ? [...draft.deleted, id] : draft.deleted,
      };
    });
  }

  /** Back to what members see; the draft on the server goes too. */
  discard(monday: string): void {
    this.edit(monday, (draft) => ({ ...draft, shifts: draft.published, deleted: [] }));
  }

  /**
   * The week as the API now has it, once it is published: no edits, and no draft on the server.
   */
  replace(monday: string, published: DraftShift[]): void {
    this.set(monday, { published, shifts: published, deleted: [] });
    this.queue(monday);
  }

  /**
   * The published week read again (a member confirmed their presence, or accepted a cover or a swap)
   *
   * A shift the supervisor changed keeps their edits, unless it is published just so; any other is as members now see it,
   * also one published meanwhile.
   */
  refresh(monday: string, published: DraftShift[]): void {
    const draft = this.weeks()[monday];
    if (!draft || changeCount(draft) === 0) {
      this.set(monday, { published, shifts: published, deleted: [] });
      return;
    }
    const byId = new Map(published.map((shift) => [shift.id, shift]));
    const mine = draft.shifts.flatMap((shift) => {
      const now = byId.get(shift.id);
      if (shift.change === 'published' || (now && sameShift(shift, now))) {
        return now ? [now] : [];
      }
      return [now ? { ...shift, slots: now.slots } : shift];
    });
    const notShown = published.filter(
      (shift) => !draft.deleted.includes(shift.id) && !draft.shifts.some((each) => each.id === shift.id),
    );
    this.set(monday, {
      published,
      shifts: withShown(mine, notShown),
      deleted: draft.deleted.filter((id) => byId.has(id)), // One no longer published is deleted already
    });
  }

  /**
   * The supervisor is shown who is now on the shifts that changed while they were editing (SCRUM-202 AC3)
   *
   * Their edits stay. The people they did not change on those shifts are now the ones on them, where they fit, and the
   * week can be published again.
   */
  sawChanges(monday: string, conflicts: PublicationConflict[]): void {
    const draft = this.weeks()[monday];
    const now: SeenByShift = Object.fromEntries(
      conflicts
        .filter((each) => each.type === 'SHIFT_CHANGED')
        .map((each) => [
          each.shiftId,
          (each.onShift ?? []).map(({ role, memberId, requiresTas }) =>
            requiresTas ? { role, memberId, requiresTas } : { role, memberId },
          ),
        ]),
    );
    if (!draft || Object.keys(now).length === 0) {
      return;
    }
    this.set(
      monday,
      {
        ...draft,
        shifts: draft.shifts.map((shift) =>
          shift.id in now ? withPeopleNow(shift, draft.seen[shift.id], now[shift.id]) : shift,
        ),
      },
      { ...draft.seen, ...now },
    );
    this.save(monday);
  }

  /**
   * When the week is published, its draft on the server is removed
   */
  published(monday: string): Observable<void> {
    return new Observable<void>((observer) => {
      const queue = this.queue(monday);
      queue.next = null;
      queue.idle.push(() => {
        observer.next();
        observer.complete();
      });
      if (!queue.sending) {
        this.send(monday, queue);
      }
    });
  }

  /** Drops the week, so the next load reads it from the API again. */
  forget(monday: string): void {
    this.queues.delete(this.queueKey(monday));
    this.store.update((store) => {
      const weeks = { ...store.weeks };
      delete weeks[monday];
      return { ...store, weeks };
    });
  }

  private update(monday: string, id: string, change: (shift: DraftShift) => DraftShift): void {
    this.edit(monday, (draft) => ({
      ...draft,
      shifts: draft.shifts.map((shift) => {
        if (shift.id !== id) {
          return shift;
        }
        const changed = change(shift);
        return { ...changed, change: shift.change === 'new' ? 'new' : 'edited' };
      }),
    }));
  }

  // A change the supervisor made: kept here, and saved on the server
  private edit(monday: string, change: (draft: WeekDraft) => WeekDraft): void {
    const draft = this.weeks()[monday];
    if (draft) {
      this.set(monday, change(draft));
      this.save(monday);
    }
  }

  // before is who the supervisor had seen on the shifts they changed: as it was, unless it is given
  private set(monday: string, draft: WeekDraft, before = this.weeks()[monday]?.seen ?? {}): void {
    const owner = this.owner();
    const week: SeenWeek = { ...draft, seen: seenOn(draft, before) };
    this.store.update((store) => ({
      owner,
      weeks: { ...(store.owner === owner ? store.weeks : {}), [monday]: week },
    }));
  }

  /** 
   * Saves the week as it now is, or discards its draft when nothing is changed any more
   */
  private save(monday: string): void {
    const queue = this.queues.get(this.queueKey(monday));
    const draft = this.weeks()[monday];
    if (!queue || !draft) {
      return;
    }
    queue.next = changeCount(draft) > 0 ? publicationRequest(monday, draft.shifts, todayInLisbon(), draft.seen) : null;
    if (!queue.sending) {
      this.send(monday, queue);
    }
  }

  private send(monday: string, queue: SaveQueue): void {
    const next = queue.next;
    if (next === undefined) {
      queue.idle.splice(0).forEach((done) => done());
      return;
    }
    queue.next = undefined;
    queue.sending = true;
    const request: Observable<unknown> = next ? this.api.save(next) : this.api.discard(isoWeek(monday));
    request.subscribe({
      next: () => this.saveFailed.set(false),
      error: () => {
        this.saveFailed.set(true);
        this.sent(monday, queue);
      },
      complete: () => this.sent(monday, queue),
    });
  }

  private sent(monday: string, queue: SaveQueue): void {
    queue.sending = false;
    this.send(monday, queue);
  }

  private queue(monday: string): SaveQueue {
    const key = this.queueKey(monday);
    let queue = this.queues.get(key);
    if (!queue) {
      queue = { sending: false, next: undefined, idle: [] };
      this.queues.set(key, queue);
    }
    return queue;
  }

  private queueKey(monday: string): string {
    return `${this.owner() ?? ''}|${monday}`;
  }
}

// Who the supervisor has seen on each published shift. When it is not known (a draft saved before SCRUM-202), one they
// changed is left out, and one they deleted has nobody: left out, it would be one published after the draft was saved.
function seenOn(week: WeekDraft, before: SeenByShift): SeenByShift {
  const unchanged = new Map(
    week.shifts.filter((shift) => shift.change === 'published').map((shift) => [shift.id, shift]),
  );
  const seen: Record<string, AssignedMember[]> = {};
  for (const { id } of week.published) {
    const shown = unchanged.get(id);
    const notKnown = week.deleted.includes(id) ? [] : undefined;
    const people = shown ? assignedTo(shown) : (before[id] ?? notKnown);
    if (people) {
      seen[id] = people;
    }
  }
  return seen;
}

/**
 * A shift the supervisor changed, with the people now on it: who they put on it and who they took off stay so, the
 * others are as now. When that is more people than a role needs, or someone twice, the shift stays as they had it.
 */
function withPeopleNow(shift: DraftShift, before: AssignedMember[] | undefined, now: AssignedMember[]): DraftShift {
  if (!before) {
    return shift; // Not known what they changed
  }
  const has = (list: AssignedMember[], one: AssignedMember) =>
    list.some((each) => each.role === one.role && each.memberId === one.memberId);
  const mine = assignedTo(shift);
  const people = [
    ...now.filter((each) => has(mine, each) || !has(before, each)),
    ...mine.filter((each) => !has(before, each) && !has(now, each)),
  ];

  const assigned = emptyAssigned();
  const onTas = emptyAssigned();
  for (const role of SLOT_ROLES) {
    const onRole = people.filter((each) => each.role === role);
    assigned[role] = onRole.map((each) => each.memberId);
    onTas[role] = balancedOnTas(
      assigned[role],
      onRole.filter((each) => each.requiresTas).map((each) => each.memberId),
      shift.crew[role],
      tasOf(shift, role),
    );
  }
  const fits = SLOT_ROLES.every((role) => assigned[role].length <= shift.crew[role]);
  const once = new Set(people.map((each) => each.memberId)).size === people.length;
  return fits && once ? { ...shift, assigned, onTas } : shift;
}
