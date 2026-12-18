import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { isoWeek, todayInLisbon } from './iso-week';
import { LicenceClass, SlotRole } from './piquete';
import { SavedDraft, ScheduleDraftApi } from './schedule-draft-api';
import { PublicationRequest, publicationRequest } from './schedule-publication';
import { changeCount, restoredWeek } from './schedule-rules';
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

  private readonly store = signal<{ owner: string | null; weeks: Record<string, WeekDraft> }>({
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
  week(monday: string): WeekDraft | undefined {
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
  load(monday: string, published: DraftShift[], saved?: SavedDraft | null): void {
    if (this.weeks()[monday]) {
      // If week already exists in draft, don't overwrite and keep its edits.
      return;
    }

    this.set(
      monday,
      saved
        ? restoredWeek(published, saved.shifts, todayInLisbon())
        : { published, shifts: published, deleted: [] },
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
   * The published week read again (a member confirmed their presence), keeping the supervisor's edits
   */
  refresh(monday: string, published: DraftShift[]): void {
    const draft = this.weeks()[monday];
    if (!draft || changeCount(draft) === 0) {
      this.set(monday, { published, shifts: published, deleted: [] });
      return;
    }
    const byId = new Map(published.map((shift) => [shift.id, shift]));
    this.set(monday, {
      ...draft,
      published,
      shifts: draft.shifts.map((shift) => {
        const now = byId.get(shift.id);
        return now ? { ...shift, slots: now.slots } : shift;
      }),
    });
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

  private set(monday: string, draft: WeekDraft): void {
    const owner = this.owner();
    this.store.update((store) => ({
      owner,
      weeks: { ...(store.owner === owner ? store.weeks : {}), [monday]: draft },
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
    queue.next = changeCount(draft) > 0 ? publicationRequest(monday, draft.shifts, todayInLisbon()) : null;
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
