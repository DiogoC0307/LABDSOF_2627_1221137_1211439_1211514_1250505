import type { Page } from '@playwright/test';
import { signIn } from './sign-in';

/**
 * What Members and Settings ask escala-api, made up (SCRUM-182): five members, one certification that expired and one
 * that is about to, and the settings with the approval on. The people do not exist, and nothing is saved: what is
 * written is given back.
 */
const person = (n: number, fullName: string, serviceType: string, ...functions: string[]) => ({
  id: `18200000-0000-4000-8000-00000000000${n}`,
  fullName,
  accessRole: 'MEMBER',
  active: true,
  rank: 'FIREFIGHTER_3RD_CLASS',
  serviceType,
  rosterStatus: 'ACTIVE_ROSTER',
  withinAgeLimit: true,
  functions,
  licences: [],
  certifications: [],
});

export const PEOPLE = [
  person(1, 'Ana Rocha', 'PROFESSIONAL', 'CREW_CHIEF', 'CREW_MEMBER'),
  person(2, 'Bruno Lopes', 'PROFESSIONAL', 'DRIVER'),
  person(3, 'Eva Couto', 'VOLUNTEER', 'DRIVER', 'CREW_MEMBER'),
  person(4, 'Filipe Simões', 'VOLUNTEER', 'CREW_MEMBER'),
  person(5, 'Nuno Silva', 'PROFESSIONAL', 'CREW_CHIEF'),
];

const renew = (member: (typeof PEOPLE)[number], certificationCode: string, expiresOn: string, daysLeft: number) => ({
  memberId: member.id,
  memberName: member.fullName,
  certificationCode,
  certificationName: certificationCode === 'TAS' ? 'Tripulante de Ambulância de Socorro' : 'Tripulante de Ambulância de Transporte',
  expiresOn,
  daysLeft,
  expired: daysLeft < 0,
});

const EXPIRING = {
  today: '2026-12-29',
  withinDays: 30,
  certifications: [renew(PEOPLE[1], 'TAT', '2026-12-20', -9), renew(PEOPLE[3], 'TAS', '2027-01-10', 12)],
};

const SETTINGS = {
  approvalRequired: true,
  adminsApprove: true,
  approvingRanks: ['CHIEF', 'FIREFIGHTER_3RD_CLASS'],
  overloadMultiple: 2,
  overloadMinimum: 3,
  certificationWarningDays: 30,
  updatedBy: null,
  updatedAt: '2026-12-29T10:00:00Z',
};

const LIMITS = {
  weeklyHours: { professional: 40, volunteer: 24 },
  extraHours: { professional: 10, volunteer: 8 },
  volunteerShift: { shorterThan: 12 },
  minimumRest: { afterVolunteerShift: 11, afterShortShift: 11, afterDayShift: 24, afterNightShift: 48, afterFullDayShift: 72 },
  changedBy: 'Synthetic Admin',
  changedAt: '2026-12-29T10:00:00Z',
  minimumRestChangedBy: 'Synthetic Admin',
  minimumRestChangedAt: '2026-12-29T10:00:00Z',
};

/** Signs in as the admin, with Members and Settings answered here. */
export async function signInAsAdmin(page: Page): Promise<void> {
  const answer = (address: string | ((url: URL) => boolean), json: object) =>
    page.route(address, (route) =>
      route.fulfill({ json: route.request().method() === 'GET' ? json : (route.request().postDataJSON() as object) }),
    );
  await answer((url) => url.pathname === '/api/v1/members', PEOPLE);
  await answer('**/api/v1/expiring-certifications', EXPIRING);
  await answer('**/api/v1/corps-settings', SETTINGS);
  await answer('**/api/v1/hour-limits', LIMITS);
  await signIn(page, 'Synthetic Admin');
}
