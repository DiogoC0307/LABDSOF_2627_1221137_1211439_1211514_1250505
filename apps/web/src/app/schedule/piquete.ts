import { texts } from '../shared/language';

/** A piquete as GET /api/v1/piquetes returns it, and the shift the supervisor sends (contracts/openapi.yaml). */

export const SLOT_ROLES = ['CREW_CHIEF', 'DRIVER', 'CREW_MEMBER'] as const;
export type SlotRole = (typeof SLOT_ROLES)[number];

export const ROLE_LABELS = texts<Record<SlotRole, string>>(
  { CREW_CHIEF: 'Crew chief', DRIVER: 'Driver', CREW_MEMBER: 'Crew member' },
  { CREW_CHIEF: 'Chefe de equipa', DRIVER: 'Condutor', CREW_MEMBER: 'Elemento da equipa' },
);

// The driving licence classes a Driver role can need (RN03, SCRUM-161)
export const LICENCE_CLASSES = ['B', 'C1', 'C', 'C1E', 'CE'] as const;
export type LicenceClass = (typeof LICENCE_CLASSES)[number];

export type PresenceStatus = 'UNCONFIRMED' | 'COMING' | 'CANNOT_COME' | 'NO_ANSWER';

export interface Slot {
  id: string;
  role: string;
  status: string;
  requiresTas?: boolean; // Its member must hold a valid TAS on the day the shift starts
  memberId?: string | null; // Who holds the slot once its week is published (SCRUM-66)
  memberName?: string | null; // Their name, so members see who is on the shift with them
  presenceStatus?: PresenceStatus | null;
  exceptionalReason?: string; // Why a supervisor assigned them directly; only for a supervisor and for them (SCRUM-86)
  alertedCoverRequestId?: string; // The request of a place nobody took, for a supervisor to assign someone
}

// How many people of a role for a shift. With requiresTas, slots that require TAS
export interface CrewNeed {
  role: SlotRole;
  count: number;
  requiresTas?: boolean;
}

export type ShiftPeriod = 'DAY' | 'NIGHT';

/**
 * A shift (SCRUM-65): period, startsAt, endsAt and minimumCrew are null on a piquete created before shifts had times.
 * minimumCrew is the number of people its crew needs, one slot each.
 * startsAt and endsAt are instants in UTC (ADR 0012).
 */
export interface Piquete {
  id: string;
  dutyDate: string;
  period?: ShiftPeriod | null;
  startsAt?: string | null;
  endsAt?: string | null;
  minimumCrew?: number | null;
  slots: Slot[];
  driverLicenceClass?: LicenceClass | null; // The licence class its drivers need; null when none is required
}

/** The body of POST /api/v1/piquetes and PUT /api/v1/piquetes/{id}. */
export interface ShiftRequest {
  dutyDate: string;
  period: ShiftPeriod;
  startsAt: string;
  endsAt: string;
  crew: CrewNeed[]; // Required roles and quantity of each role for the shift. When count is 0, the role is not required for the shift.
  driverLicenceClass?: LicenceClass | null; // The licence class the Driver role needs (SCRUM-161); null for "Not required"
}

/** What the form opens on: a new shift on a day, or a shift to change. */
export type ShiftFormTarget = { kind: 'add'; date: string } | { kind: 'edit'; piquete: Piquete };
