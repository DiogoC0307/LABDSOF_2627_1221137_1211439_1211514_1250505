import { LicenceClass, Slot, SlotRole } from './piquete';

export type ShiftChange = 'new' | 'edited' | 'published';
export type Crew = Record<SlotRole, number>;
export type Assigned = Record<SlotRole, string[]>;

export interface DraftShift {
  id: string;
  dutyDate: string;
  start: number;
  end: number;
  crew: Crew; // How many people each role needs.
  assigned: Assigned; // The members assigned to the shift
  tas?: Crew; // How many of each role need a valid TAS
  onTas?: Assigned; // The members of each role that are on the slots that require TAS
  licence?: LicenceClass | null; // The licence class its drivers need (RN03, SCRUM-161); null or left out: not required
  slots: Slot[];
  change: ShiftChange;
}

export interface WeekDraft {
  published: DraftShift[];
  shifts: DraftShift[];
  deleted: string[]; // Published shifts deleted in the draft
}

// A member in the Schedule Page, their identity and available roles.
export interface ScheduleMember {
  id: string;
  name: string;
  serviceType?: string; // PROFESSIONAL or VOLUNTEER
  roles: SlotRole[];
}

export function emptyCrew(): Crew {
  return { CREW_CHIEF: 0, DRIVER: 0, CREW_MEMBER: 0 };
}

export function emptyAssigned(): Assigned {
  return { CREW_CHIEF: [], DRIVER: [], CREW_MEMBER: [] };
}

/** 
 * How many of the role's people must hold a valid TAS on the shift
 */
export function tasOf(shift: DraftShift, role: SlotRole): number {
  return shift.tas?.[role] ?? 0;
}

/** The licence class the shift's drivers need, only while it has drivers (RN03, SCRUM-161). */
export function licenceOf(shift: DraftShift): LicenceClass | null {
  return shift.crew.DRIVER > 0 ? (shift.licence ?? null) : null;
}

/** 
 * The role's members who are on a slot that requires TAS ~
 */
export function onTasOf(shift: DraftShift, role: SlotRole): string[] {
  return shift.onTas?.[role] ?? [];
}

/**
 * The members of a role split between its slots that require TAS and the others
 * 
 * When the number with TAS changes, those that no longer fit move to the other group, so nobody is
 * taken off the shift
 */
export function balancedOnTas(
  assigned: string[],
  onTas: string[],
  needed: number,
  tas: number,
): string[] {
  const withTas = onTas.filter((id) => assigned.includes(id)).slice(0, tas);
  const others = assigned.filter((id) => !withTas.includes(id));
  const room = Math.max(0, needed - tas);
  return [...withTas, ...others.slice(room)].slice(0, tas);
}
