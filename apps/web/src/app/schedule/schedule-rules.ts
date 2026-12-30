import { addDays } from './iso-week';
import { Piquete, ROLE_LABELS, SLOT_ROLES, SlotRole } from './piquete';
import {
  Assigned,
  Crew,
  DraftShift,
  ScheduleMember,
  WeekDraft,
  emptyAssigned,
  emptyCrew,
  licenceOf,
  onTasOf,
  tasOf,
} from './schedule-model';
import type { AssignedMember, PublishedShift, SeenShift } from './schedule-publication';
import { SHIFT_FORM } from './shift-texts';
import { lisbonTime } from './shift-time';
import { MISSING, SHIFT } from './texts';

// Schedule page's rules

export const MINUTES_IN_DAY = 24 * 60;
export const LONGEST_NEW_SHIFT = 12 * 60; // Maximum lenght of a shift
export const MAXIMUM_PER_ROLE = 50; // Maximum number of people required for a role in a shift

// The minimum free time for a new shift button to appear
export const MIN_FREE_TIME_FOR_NEW_SHIFT_BUTTON = 2 * 60;

export interface Range {
  from: number;
  to: number;
}

// Returns a written time in format "HH:MM" for the given minutes
export function timeLabel(minutes: number): string {
  if (minutes === MINUTES_IN_DAY) {
    return '24:00';
  }

  const clock = ((minutes % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;

  return `${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`;
}

/**
 * Parses a written time into minutes from midnight
 *
 * H, HH, H:MM, HH:MM, H.MM, HH.MM, HhMM, HHhMM and HMM all work, and a trailing "(next day)" or "(dia seguinte)" is ignored.
 */
export function parseTime(text: string): number | null {
  const written = text.trim().replace(/\s*\((next day|dia seguinte)\)$/i, '');
  // With a separator: H:MM, HH.MM, HhMM; digits only: H, HH, HMM, HHMM, the last two digits being the minutes
  const separated = /^(\d{1,2})[:.h](\d{2})h?$/i.exec(written);
  const digitsOnly = /^(\d{1,4})h?$/i.exec(written);

  let hours: number;
  let minutes: number;
  if (separated) {
    hours = Number(separated[1]);
    minutes = Number(separated[2]);
  } else if (digitsOnly) {
    const digits = digitsOnly[1];
    hours = Number(digits.length > 2 ? digits.slice(0, -2) : digits);
    minutes = digits.length > 2 ? Number(digits.slice(-2)) : 0;
  } else {
    return null;
  }
  if (minutes > 59 || hours > 24 || (hours === 24 && minutes > 0)) {
    return null;
  }

  return hours * 60 + minutes;
}

// A written end time, in minutes from the start of the shift.
export function endAfter(start: number, time: number): number {
  return time <= start ? time + MINUTES_IN_DAY : time;
}

// "HH:MM - HH:MM label"
export function rangeLabel(start: number, end: number): string {
  return `${timeLabel(start)} – ${timeLabel(end)}`;
}

// "HH:MM to HH:MM label"
export function rangeWords(start: number, end: number): string {
  return `${timeLabel(start)} to ${timeLabel(end)}`;
}

// For shifts that go past midnight, returns the shift's segments for each day
export function daySegments(
  shift: DraftShift,
): { date: string; from: number; to: number; continued: boolean }[] {
  const segments = [
    {
      date: shift.dutyDate,
      from: shift.start,
      to: Math.min(shift.end, MINUTES_IN_DAY),
      continued: false,
    },
  ];

  // Pushes a segment for the next day if the shift goes past midnight
  if (shift.end > MINUTES_IN_DAY) {
    segments.push({
      date: addDays(shift.dutyDate, 1),
      from: 0,
      to: shift.end - MINUTES_IN_DAY,
      continued: true,
    });
  }

  return segments;
}

/**
 * The free times of a day, given the times its shifts cover
 */
export function freeGaps(covered: Range[], shortest = MIN_FREE_TIME_FOR_NEW_SHIFT_BUTTON): Range[] {
  const sorted = covered
    .map(({ from, to }) => ({ from: Math.max(0, from), to: Math.min(MINUTES_IN_DAY, to) }))
    .filter(({ from, to }) => to > from)
    .sort((a, b) => a.from - b.from);

  const gaps: Range[] = [];
  let free = 0;

  for (const range of sorted) {
    if (range.from - free >= shortest) {
      gaps.push({ from: free, to: range.from });
    }
    free = Math.max(free, range.to);
  }

  if (MINUTES_IN_DAY - free >= shortest) {
    gaps.push({ from: free, to: MINUTES_IN_DAY });
  }
  return gaps;
}

// New shift range for a free gap
export function newShiftRange(gap: Range): Range {
  if (gap.from === 0 && gap.to === MINUTES_IN_DAY) {
    return { from: 8 * 60, to: 20 * 60 };
  }

  return { from: gap.from, to: Math.min(gap.to, gap.from + LONGEST_NEW_SHIFT) };
}

export function totalOf(crew: Crew): number {
  return SLOT_ROLES.reduce((sum, role) => sum + crew[role], 0);
}

export function assignedCount(shift: DraftShift): number {
  return SLOT_ROLES.reduce((sum, role) => sum + shift.assigned[role].length, 0);
}

// The number of people missing from a shift
export function missingCount(shift: DraftShift): number {
  return SLOT_ROLES.reduce(
    (sum, role) => sum + Math.max(0, shift.crew[role] - shift.assigned[role].length),
    0,
  );
}

/**
 * What a "needed" box keeps as the supervisor types: digits only, at most MAXIMUM_PER_ROLE. An empty box or 0 is
 * kept as typed and changes nothing (count 0): the role's button takes the role off.
 */
export function readNeeded(value: string): { shown: string; count: number } {
  const digits = value.replace(/\D/g, '').slice(0, 2);
  const count = Math.min(MAXIMUM_PER_ROLE, Number(digits));
  if (count === 0) {
    return { shown: digits, count: 0 };
  }
  return { shown: String(count), count };
}

/**
 * What is wrong with the number of a role's people who need a TAS, or null
 * 
 * At least 1 while "Requires TAS" is on, and never more than the role needs
 */
export function tasError(needed: number, withTas: number): string | null {
  if (withTas < 1) {
    return SHIFT_FORM().atLeastOneTas;
  }
  if (withTas > needed) {
    return SHIFT_FORM().tooManyTas(needed);
  }
  return null;
}

// Who a short shift still needs, by role: "Needs 1 driver, 2 crew members"
export function missingLabel(shift: DraftShift): string {
  const parts = SLOT_ROLES.map((role) => ({
    role,
    missing: shift.crew[role] - shift.assigned[role].length,
  }))
    .filter((each) => each.missing > 0)
    .map(({ role, missing }) => MISSING()[role](missing));
  return SHIFT().needs(parts.join(', '));
}

/** How many people the shift has and needs: "4 of 5 firefighters". A shift from before roles has none yet. */
export function peopleLabel(shift: DraftShift): string {
  const required = totalOf(shift.crew);
  if (required === 0) {
    return SHIFT().noRoles;
  }
  return SHIFT().people(assignedCount(shift), required);
}

/** Whether every role the shift needs has its people. */
export function isFull(shift: DraftShift): boolean {
  return totalOf(shift.crew) > 0 && missingCount(shift) === 0;
}

/** The shift's state in words: no roles yet, full, or who it still needs. */
export function stateLabel(shift: DraftShift): string {
  if (totalOf(shift.crew) === 0) {
    return SHIFT().chooseRoles;
  }
  return isFull(shift) ? SHIFT().full : missingLabel(shift);
}

/** A place on a shift: who holds it, or nobody yet. */
export interface ShiftPlace {
  key: string;
  role: SlotRole;
  requiresTas: boolean;
  memberId: string | null;
}

/**
 * Every place of the shift, in the order of the roles (SCRUM-184): those that require TAS first, and in each the people
 * before the open places.
 */
export function placesOf(shift: DraftShift): ShiftPlace[] {
  return SLOT_ROLES.flatMap((role) => {
    const tas = Math.min(tasOf(shift, role), shift.crew[role]);
    const onTas = onTasOf(shift, role);
    return [
      { requiresTas: true, needed: tas },
      { requiresTas: false, needed: shift.crew[role] - tas },
    ].flatMap(({ requiresTas, needed }) => {
      const people = shift.assigned[role].filter((id) => onTas.includes(id) === requiresTas);
      const open = Array.from({ length: Math.max(0, needed - people.length) }, () => null);
      return [...people, ...open].map((memberId, index) => ({
        key: [role, requiresTas, memberId ?? `open-${index}`].join('-'),
        role,
        requiresTas,
        memberId,
      }));
    });
  });
}

/**
 * Past: on a day before today. Not editable.
 *
 * Full: every role it needs has its people. Editable.
 *
 * Short: someone is missing, or it has no roles yet. Editable.
 */
export type ShiftState = 'past' | 'full' | 'short';

export function shiftState(shift: DraftShift, today: string): ShiftState {
  if (shift.dutyDate < today) {
    return 'past';
  }
  return isFull(shift) ? 'full' : 'short';
}

/** Whether the shift has started. From then on it can't be swapped (SCRUM-184). */
export function hasStarted(shift: DraftShift, now: Date): boolean {
  return minutesInto(shift.dutyDate, now) >= shift.start;
}

/** Whether the shift has ended. Until then its people can still be said to come or not (SCRUM-184). */
export function hasEnded(shift: DraftShift, now: Date): boolean {
  return minutesInto(shift.dutyDate, now) >= shift.end;
}

// Minutes from the midnight of the day until now, on the Lisbon clock, as a shift's start and end are kept
function minutesInto(day: string, now: Date): number {
  const { date, minutes } = lisbonTime(now.toISOString());
  const days = Math.round((Date.parse(date) - Date.parse(day)) / 86_400_000);
  return days * MINUTES_IN_DAY + minutes;
}

// The roles a shift needs
export function rolesOf(crew: Crew): SlotRole[] {
  return SLOT_ROLES.filter((role) => crew[role] > 0);
}

export type RoleState = 'full' | 'short';

export function roleState(required: number, assigned: number): RoleState {
  return assigned >= required ? 'full' : 'short';
}

export interface Candidate {
  member: ScheduleMember;
  functions: string; // Ex: "Crew chief · Driver"
  alreadyOn: string | null; // Another shift of theirs that day, which does not overlap this one
}

/**
 * Who can be assigned to the shift in that role: the members with the role the eligibility worker found ELIGIBLE
 * (RN01, RN02 on a slot that requires TAS, RN05, RN06; SCRUM-171), who are not on the shift already.
 */
export function candidates(
  shift: DraftShift,
  role: SlotRole,
  members: ScheduleMember[],
  weekShifts: DraftShift[],
  eligible: ReadonlySet<string>,
): Candidate[] {
  const onShift = new Set(SLOT_ROLES.flatMap((each) => shift.assigned[each]));

  return members
    .filter(
      (member) => member.roles.includes(role) && eligible.has(member.id) && !onShift.has(member.id),
    )
    .map((member) => ({
      member,
      others: weekShifts.filter(
        (each) =>
          each.id !== shift.id &&
          SLOT_ROLES.some((slot) => each.assigned[slot].includes(member.id)),
      ),
    }))
    .map(({ member, others }) => {
      const sameDay = others.find((other) => other.dutyDate === shift.dutyDate);
      return {
        member,
        functions: member.roles.map((each) => ROLE_LABELS()[each]).join(' · '),
        alreadyOn: sameDay ? rangeLabel(sameDay.start, sameDay.end) : null,
      };
    });
}

// The number of changes in a draft week, including deleted shifts
export function changeCount(draft: WeekDraft | undefined): number {
  if (!draft) {
    return 0;
  }
  return draft.shifts.filter((shift) => shift.change !== 'published').length + draft.deleted.length;
}

// Count the roles in a piquete's slots, those that require TAS, and who holds them once the week is published
function countSlots(slots: Piquete['slots']): { crew: Crew; assigned: Assigned; tas: Crew; onTas: Assigned } {
  const crew = emptyCrew();
  const assigned = emptyAssigned();
  const tas = emptyCrew();
  const onTas = emptyAssigned();
  for (const slot of slots) {
    if (!(SLOT_ROLES as readonly string[]).includes(slot.role)) {
      continue;
    }
    const role = slot.role as SlotRole;
    crew[role]++;
    if (slot.requiresTas) {
      tas[role]++;
    }
    if (slot.memberId) {
      assigned[role].push(slot.memberId);
      if (slot.requiresTas) {
        onTas[role].push(slot.memberId);
      }
    }
  }
  return { crew, assigned, tas, onTas };
}

/**
 * A piquete from the API as a published draft shift, or null when it has no times yet.
 */
export function fromPiquete(piquete: Piquete): DraftShift | null {
  if (!piquete.startsAt || !piquete.endsAt) {
    return null;
  }

  const times = shiftMinutes(piquete.dutyDate, piquete.startsAt, piquete.endsAt);
  if (!times) {
    return null;
  }

  const { crew, assigned, tas, onTas } = countSlots(piquete.slots);

  // Add any extra crew members needed
  const extra = (piquete.minimumCrew ?? 0) - totalOf(crew);
  if (extra > 0) {
    crew.CREW_MEMBER += extra;
  }

  return {
    id: piquete.id,
    dutyDate: piquete.dutyDate,
    start: times.start,
    end: times.end,
    crew,
    assigned,
    tas,
    onTas,
    ...(piquete.driverLicenceClass ? { licence: piquete.driverLicenceClass } : {}),
    slots: piquete.slots,
    change: 'published',
  };
}

/**
 * A shift's start and end instants as minutes from the midnight of its duty date, on the Lisbon clock; the end is
 * past 1440 when the shift ends the next day. Null when it ends before it starts.
 */
export function shiftMinutes(
  dutyDate: string,
  startsAt: string,
  endsAt: string,
): { start: number; end: number } | null {
  const start = lisbonTime(startsAt);
  const end = lisbonTime(endsAt);
  const days = Math.round(
    (Date.parse(`${end.date}T00:00:00Z`) - Date.parse(`${dutyDate}T00:00:00Z`)) / 86_400_000,
  );

  const startMinutes = start.date === dutyDate ? start.minutes : 0;
  const endMinutes = Math.min(days * MINUTES_IN_DAY + end.minutes, startMinutes + MINUTES_IN_DAY);
  return endMinutes > startMinutes ? { start: startMinutes, end: endMinutes } : null;
}

/**
 * The week as the supervisor saved it on the server, over the week as it is now published
 *
 * Shifts on days that have passed are as published. A saved shift that is no longer published (deleted by a later
 * publication) is left out
 * 
 * A saved shift is edited when it differs from the published one, unless only the people on it changed since the
 * supervisor saw it: then it is as published (SCRUM-202)
 *
 * seen is who they saw on each published shift, left out by a draft saved before SCRUM-202. A shift missing from it was
 * published after they saved the draft, so they did not delete it; it can be a new shift of the draft itself.
 */
export function restoredWeek(
  published: DraftShift[],
  saved: PublishedShift[],
  today: string,
  seen?: SeenShift[],
): WeekDraft {
  const byId = new Map(published.map((shift) => [shift.id, shift]));
  const seenOn = new Map(seen?.map((shift) => [shift.shiftId, shift.assigned]));
  const kept = saved
    .filter((shift) => shift.dutyDate >= today)
    .map((shift) => fromSaved(shift, shift.id ? byId.get(shift.id) : undefined, seenOn.get(shift.id ?? '')))
    .filter((shift): shift is DraftShift => shift !== null);
  const keptIds = new Set(kept.map((shift) => shift.id));
  const left = published.filter((shift) => shift.dutyDate >= today && !keptIds.has(shift.id));
  const neverSeen = left.filter((shift) => seen !== undefined && !seenOn.has(shift.id));

  return {
    published,
    shifts: [...published.filter((shift) => shift.dutyDate < today), ...withShown(kept, neverSeen)],
    deleted: left.filter((shift) => !neverSeen.includes(shift)).map((shift) => shift.id),
  };
}

/**
 * The draft's shifts and those published that the supervisor had not seen. A new shift of theirs that is one of these
 * was published after the page stopped waiting for the checks: it is the published one, not a second shift.
 */
export function withShown(shifts: DraftShift[], published: DraftShift[]): DraftShift[] {
  return [
    ...shifts.filter((shift) => shift.change !== 'new' || !published.some((each) => sameShift(shift, each))),
    ...published,
  ];
}

// The members on a saved shift, by role, and those on the slots that require TAS
function peopleOn(saved: AssignedMember[]): { assigned: Assigned; onTas: Assigned } {
  const assigned = emptyAssigned();
  const onTas = emptyAssigned();
  for (const each of saved) {
    assigned[each.role].push(each.memberId);
    if (each.requiresTas) {
      onTas[each.role].push(each.memberId);
    }
  }
  return { assigned, onTas };
}

// A saved shift as a draft shift; seen is who the supervisor saw on it, when it is known
function fromSaved(
  saved: PublishedShift,
  original: DraftShift | undefined,
  seen: AssignedMember[] | undefined,
): DraftShift | null {
  if (saved.id && !original) {
    return null;
  }
  const times = shiftMinutes(saved.dutyDate, saved.startsAt, saved.endsAt);
  if (!times) {
    return null;
  }

  // A role with slots that require TAS and slots that don't is saved as two entries
  const crew = emptyCrew();
  const tas = emptyCrew();
  for (const need of saved.crew) {
    crew[need.role] += need.count;
    if (need.requiresTas) {
      tas[need.role] += need.count;
    }
  }

  const shift: DraftShift = {
    id: saved.id ?? saved.key,
    dutyDate: saved.dutyDate,
    start: times.start,
    end: times.end,
    crew,
    ...peopleOn(saved.assigned),
    tas,
    ...(saved.driverLicenceClass ? { licence: saved.driverLicenceClass } : {}),
    slots: original?.slots ?? [],
    change: 'published',
  };
  if (!original) {
    return { ...shift, change: 'new' };
  }
  if (seen && sameShift(shift, { ...original, ...peopleOn(seen) })) {
    return original; // The supervisor did not change it: whoever is on it now stays
  }
  return sameShift(shift, original) ? shift : { ...shift, change: 'edited' };
}

export function sameShift(a: DraftShift, b: DraftShift): boolean {
  const sorted = (list: string[]) => [...list].sort((x, y) => x.localeCompare(y)).join(',');
  return (
    a.dutyDate === b.dutyDate &&
    a.start === b.start &&
    a.end === b.end &&
    licenceOf(a) === licenceOf(b) &&
    SLOT_ROLES.every(
      (role) =>
        a.crew[role] === b.crew[role] &&
        sorted(a.assigned[role]) === sorted(b.assigned[role]) &&
        tasOf(a, role) === tasOf(b, role) &&
        sorted(onTasOf(a, role)) === sorted(onTasOf(b, role)),
    )
  );
}
