import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, map, exhaustMap, switchMap, takeWhile, timer, last, timeout, catchError, of } from 'rxjs';
import { addDays, isoWeek, longDay } from './iso-week';
import { CrewNeed, LicenceClass, ROLE_LABELS, SLOT_ROLES, ShiftPeriod, SlotRole } from './piquete';
import { ConflictLine } from './schedule-dialogs';
import { DraftShift, ScheduleMember, licenceOf, onTasOf, tasOf } from './schedule-model';
import { MINUTES_IN_DAY, rangeLabel, timeLabel } from './schedule-rules';
import { lisbonInstant } from './shift-time';

export type PublicationStatus = 'CHECKING' | 'PUBLISHED' | 'BLOCKED' | 'SUPERSEDED';

export type ConflictType = 'SHIFT_CHANGED' | 'EMPTY_SHIFT' | 'INELIGIBLE' | 'NOT_CHECKED';

// A member on a shift, as the API takes and gives it
export interface AssignedMember {
  role: SlotRole;
  memberId: string;
  requiresTas?: boolean;
}

// Why the week can't be published, as the API answers it
export interface PublicationConflict {
  type: ConflictType;
  shiftKey: string; // The draft shift's id
  shiftId: string;
  dutyDate: string;
  memberId?: string | null;
  role?: SlotRole | null;
  rules?: string[] | null; // RN01, RN02, RN03, RN05, RN06, RN07, RN08, RN12, RN13, RN14
  onShift?: (AssignedMember & { memberName: string })[] | null; // Who is on a SHIFT_CHANGED shift now (SCRUM-202)
}

export interface Publication {
  id: string;
  week: string;
  status: PublicationStatus;
  conflicts: PublicationConflict[];
}

// A shift as POST /api/v1/schedule-publications takes it
export interface PublishedShift {
  key: string;
  id: string | null;
  dutyDate: string;
  period: ShiftPeriod;
  startsAt: string;
  endsAt: string;
  crew: CrewNeed[];
  assigned: AssignedMember[];
  driverLicenceClass?: LicenceClass; // The licence class the Driver role needs, left out when none is (SCRUM-161)
}

// Who the supervisor last saw on a published shift (SCRUM-202)
export interface SeenShift {
  shiftId: string;
  assigned: AssignedMember[];
}

// The same, by the shift's id. A shift the supervisor changed before SCRUM-202 has none: it is not known
export type SeenByShift = Readonly<Record<string, AssignedMember[]>>;

export interface PublicationRequest {
  week: string;
  shifts: PublishedShift[];
  seen?: SeenShift[]; // Also on the shifts the supervisor deleted, which are not in shifts
}

// How a publication ended for the page. TIMEOUT when the checks didn't finish in time
export type PublicationOutcome =
  | { kind: 'published' }
  | { kind: 'blocked'; conflicts: PublicationConflict[] }
  | { kind: 'timeout' };

const POLL_EVERY_MS = 1000;
const GIVE_UP_AFTER_MS = 60_000;

// A shift created in this draft has a client id until the API gives it one
export function isNewShift(id: string): boolean {
  return id.startsWith('new-');
}

export function periodOf(shift: DraftShift): ShiftPeriod {
  return shift.start >= 8 * 60 && shift.start < 20 * 60 && shift.end <= MINUTES_IN_DAY ? 'DAY' : 'NIGHT';
}

function instantOf(dutyDate: string, minutes: number): string {
  const days = Math.floor(minutes / MINUTES_IN_DAY);
  return lisbonInstant(addDays(dutyDate, days), timeLabel(minutes - days * MINUTES_IN_DAY));
}

// Who is on a shift, by role in the order of SLOT_ROLES
export function assignedTo(shift: DraftShift): AssignedMember[] {
  return SLOT_ROLES.flatMap((role) =>
    shift.assigned[role].map((memberId) =>
      onTasOf(shift, role).includes(memberId) ? { role, memberId, requiresTas: true } : { role, memberId },
    ),
  );
}

export function publicationRequest(
  monday: string,
  shifts: DraftShift[],
  today: string,
  seen: SeenByShift = {},
): PublicationRequest {
  return {
    week: isoWeek(monday),
    shifts: shifts
      .filter((shift) => shift.dutyDate >= today)
      .map((shift) => ({
        key: shift.id,
        id: isNewShift(shift.id) ? null : shift.id,
        dutyDate: shift.dutyDate,
        period: periodOf(shift),
        startsAt: instantOf(shift.dutyDate, shift.start),
        endsAt: instantOf(shift.dutyDate, shift.end),
        crew: SLOT_ROLES.flatMap((role) => crewOf(shift, role)),
        assigned: assignedTo(shift),
        ...withLicence(shift),
      })),
    seen: Object.entries(seen).map(([shiftId, assigned]) => ({ shiftId, assigned })),
  };
}

function withLicence(shift: DraftShift): { driverLicenceClass?: LicenceClass } {
  const licence = licenceOf(shift);
  return licence ? { driverLicenceClass: licence } : {};
}

// A role's crew: the slots that require TAS as an entry of their own, then the others
function crewOf(shift: DraftShift, role: SlotRole): CrewNeed[] {
  const tas = Math.min(tasOf(shift, role), shift.crew[role]);
  const others: CrewNeed = { role, count: shift.crew[role] - tas };
  return tas > 0 ? [{ role, count: tas, requiresTas: true }, others] : [others];
}

@Injectable({ providedIn: 'root' })
export class SchedulePublisher {
  private readonly http = inject(HttpClient);

  /**
   * Sends the week and follows its checks: PUBLISHED, BLOCKED with the conflicts, or TIMEOUT after a minute still
   * CHECKING.
   */
  publish(request: PublicationRequest): Observable<PublicationOutcome> {
    return this.http.post<Publication>('/api/v1/schedule-publications', request).pipe(
      switchMap((started) =>
        started.status === 'CHECKING' ? this.follow(started.id) : of(started),
      ),
      map((done) => outcome(done)),
    );
  }

  private follow(id: string): Observable<Publication> {
    return timer(POLL_EVERY_MS, POLL_EVERY_MS).pipe(
      // A slow answer is waited for, and a read that fails is tried again at the next one (SCRUM-230)
      exhaustMap(() =>
        this.http.get<Publication>(`/api/v1/schedule-publications/${id}`).pipe(catchError(() => EMPTY)),
      ),
      takeWhile((publication) => publication.status === 'CHECKING', true),
      last(),
      timeout({ first: GIVE_UP_AFTER_MS }),
      catchError((error: unknown) => {
        if (error instanceof Error && error.name === 'TimeoutError') {
          return of({ id, week: '', status: 'CHECKING' as const, conflicts: [] });
        }
        throw error;
      }),
    );
  }
}

function outcome(publication: Publication): PublicationOutcome {
  switch (publication.status) {
    case 'PUBLISHED':
      return { kind: 'published' };
    case 'BLOCKED':
      return { kind: 'blocked', conflicts: publication.conflicts };
    default:
      return { kind: 'timeout' };
  }
}

const RULE_PROBLEMS: Record<string, string> = {
  RN01: "isn't on the active roster, so they can't be scheduled.",
  RN02: "doesn't have a valid TAS on the day of this shift.",
  RN03: "doesn't have a valid driving licence of the class this vehicle needs on the day of this shift.",
  RN05: 'is on another shift at the same time.',
  RN06: "said they can't come during this shift.",
  RN07: "doesn't have enough rest between this shift and another one.",
  RN08: "can't be scheduled, as they are past the active-roster age limit.",
  RN12: 'would go over their weekly hours limit with this shift.',
  RN13: "is on a night shift the night before or after, and volunteers can't do two in a row.",
  RN14: "can't be on this shift, as it is too long for a volunteer.",
};

// Given a list of conflicts, the shifts and the members, returns a list of lines to show in the dialog.
// published is the week as the page last showed it: it has the shifts the supervisor deleted, no longer in the draft.
export function conflictLines(
  conflicts: PublicationConflict[],
  shifts: DraftShift[],
  members: ScheduleMember[],
  published: DraftShift[] = [],
): ConflictLine[] {
  return conflicts.map((conflict) => {
    const drafted = shifts.find((each) => each.id === conflict.shiftKey);
    const deleted = drafted ? undefined : published.find((each) => each.id === conflict.shiftKey);
    const shift = drafted ?? deleted;
    const when = shift
      ? `${longDay(shift.dutyDate)}, ${rangeLabel(shift.start, shift.end)}`
      : longDay(conflict.dutyDate);
    if (conflict.type === 'SHIFT_CHANGED') {
      const notInTheDraft = deleted ? NOT_IN_THE_DRAFT.deleted : NOT_IN_THE_DRAFT.new;
      const after = drafted ? ifPublishedAgain(conflict, drafted, members) : notInTheDraft;
      const problem = `${onItNow(conflict)} ${after}`.trim();
      return { shiftKey: drafted ? drafted.id : null, shift: when, problem, changed: true };
    }
    return { shiftKey: conflict.shiftKey, shift: when, problem: problemOf(conflict, members) };
  });
}

// "Ana Costa, Rui Dias and Marta Reis"
function listed(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');
}

// Who is now on a shift that changed while the supervisor was editing (SCRUM-202)
function onItNow(conflict: PublicationConflict): string {
  const now = conflict.onShift ?? [];
  if (now.length === 0) {
    return 'Nobody is on this shift now.';
  }
  const people = now.map((each) => `${each.memberName} (${ROLE_LABELS[each.role]})`);
  return `On this shift now: ${listed(people)}.`;
}

// What publishing again does to a changed shift that is not in the draft: deleted, or not on the page yet
const NOT_IN_THE_DRAFT = {
  deleted: 'You deleted it: if you publish again, it is cancelled for them.',
  new: 'It was published while you were editing: if you publish again, it stays.',
};

// What publishing the draft as it now is does to the people on that shift
function ifPublishedAgain(conflict: PublicationConflict, drafted: DraftShift, members: ScheduleMember[]): string {
  const now = conflict.onShift ?? [];
  if (drafted.change === 'published') {
    // Another publication changed it and the supervisor did not: the page takes it as it now is
    return now.length > 0 ? 'If you publish again, they stay on it.' : '';
  }
  const mine = assignedTo(drafted);
  const same = (a: AssignedMember, b: AssignedMember) => a.memberId === b.memberId && a.role === b.role;
  const leaving = now
    .filter((each) => !mine.some((one) => one.memberId === each.memberId))
    .map((each) => each.memberName);
  // Who the supervisor put on it, and also who comes back to it or changes role
  const placed = mine
    .filter((each) => !now.some((one) => same(one, each)))
    .map((each) => {
      const name =
        now.find((one) => one.memberId === each.memberId)?.memberName ??
        members.find((one) => one.id === each.memberId)?.name;
      return `${name ?? 'a member'} (${ROLE_LABELS[each.role]})`;
    });

  const changes = [
    ...(leaving.length > 0 ? [`take ${listed(leaving)} off it`] : []),
    ...(placed.length > 0 ? [`put ${listed(placed)} on it`] : []),
  ].join(' and ');
  if (now.length > 0 && now.every((each) => mine.some((one) => same(one, each)))) {
    const more = changes ? ` and your changes ${changes}` : ' with your changes';
    return `If you publish again, they stay on it${more}.`;
  }
  return changes ? `If you publish again, your changes ${changes}.` : '';
}

function problemOf(conflict: PublicationConflict, members: ScheduleMember[]): string {
  if (conflict.type === 'EMPTY_SHIFT') {
    return 'Nobody is on this shift. Add someone to it or delete it.';
  }
  const name = members.find((member) => member.id === conflict.memberId)?.name ?? 'A member';
  const who = conflict.role ? `${name} (${ROLE_LABELS[conflict.role]})` : name;
  if (conflict.type === 'NOT_CHECKED') {
    return `${who} couldn't be checked. Publish again to check them again.`;
  }
  const rules = conflict.rules ?? [];
  if (rules.length === 0) {
    return `${who} can't be on this shift.`;
  }
  return rules
    .map((rule, index) => {
      const problem = RULE_PROBLEMS[rule] ?? `can't be on this shift (${rule}).`;
      return `${index === 0 ? who : 'They also'} ${problem}`;
    })
    .join(' ');
}
