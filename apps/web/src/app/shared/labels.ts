import { AccessRole } from '../auth/auth.service';

/**
 * The API's codes in words. One place for all of them, so a code is never shown to a person; the first ones are the
 * access roles (SCRUM-183).
 */
export const ACCESS_ROLE_LABELS: Readonly<Record<AccessRole, string>> = {
  MEMBER: 'Member',
  SUPERVISOR: 'Supervisor',
  ADMIN: 'Admin',
};
