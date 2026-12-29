import { AccessRole } from '../auth/auth.service';

export { ROLE_LABELS as FUNCTION_LABELS } from '../schedule/piquete';

/**
 * The API's codes in words. One place for all of them, so a code is never shown to a person: the access roles
 * (SCRUM-183), the ranks, rosters and weekdays (SCRUM-185). The functions are the roles of a shift, with its words.
 */
export const ACCESS_ROLE_LABELS: Readonly<Record<AccessRole, string>> = {
  MEMBER: 'Member',
  SUPERVISOR: 'Supervisor',
  ADMIN: 'Admin',
};

export const RANK_LABELS: Readonly<Record<string, string>> = {
  CADET: 'Cadet',
  TRAINEE: 'Trainee',
  FIREFIGHTER_3RD_CLASS: 'Firefighter, 3rd class',
  FIREFIGHTER_2ND_CLASS: 'Firefighter, 2nd class',
  FIREFIGHTER_1ST_CLASS: 'Firefighter, 1st class',
  SUB_CHIEF: 'Sub-chief',
  CHIEF: 'Chief',
  OFFICER: 'Officer',
  COMMANDER: 'Commander',
};

export const ROSTER_LABELS: Readonly<Record<string, string>> = {
  COMMAND_ROSTER: 'Command roster',
  ACTIVE_ROSTER: 'Active roster',
  RESERVE_ROSTER: 'Reserve roster',
  HONORARY_ROSTER: 'Honorary roster',
};

export const WEEKDAY_LABELS: Readonly<Record<string, string>> = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
};

/** What a member answered about a shift they are on (SCRUM-184). */
export const PRESENCE_LABELS: Readonly<Record<string, string>> = {
  UNCONFIRMED: 'Not answered',
  COMING: 'Coming',
  CANNOT_COME: "Can't come",
  NO_ANSWER: 'No answer',
};

export const SERVICE_TYPE_LABELS: Readonly<Record<string, string>> = {
  PROFESSIONAL: 'Professional',
  VOLUNTEER: 'Volunteer',
};

/** The words of a code; a code the app does not know yet is shown as words too ("NEW_RANK" is "New rank"). */
export function inWords(labels: Readonly<Record<string, string>>, code: string): string {
  const words = code.replaceAll('_', ' ').toLowerCase();
  return labels[code] ?? words.charAt(0).toUpperCase() + words.slice(1);
}
