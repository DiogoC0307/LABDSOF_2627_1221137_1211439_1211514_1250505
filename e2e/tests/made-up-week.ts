import { expect, type Page } from '@playwright/test';
import { signIn } from './sign-in';

/**
 * A made-up week for the Schedule (SCRUM-184): Thursday 24 December 2026, 10:00, in the week of 21 to 27 December. What
 * the page asks escala-api about the week is answered here, so it has the same content on every stack and nothing is
 * saved. The people do not exist.
 */
export const TODAY = '2026-12-24';
const NOW = new Date(`${TODAY}T10:00:00Z`);

/** The seeded Synthetic Member, on the shifts of this week; for the supervisor, a colleague. */
const ME = 'me';

type Role = 'CREW_CHIEF' | 'DRIVER' | 'CREW_MEMBER';
type Presence = 'UNCONFIRMED' | 'COMING';

export interface Place {
  role: Role;
  name?: string; // null in the API: nobody yet
  presence?: Presence;
  tas?: boolean;
}

export interface MadeUpShift {
  id: string;
  date: string;
  night?: boolean;
  places: Place[];
}

const chief = (name?: string, presence?: Presence): Place => ({ role: 'CREW_CHIEF', name, presence });
const driver = (name?: string, presence?: Presence): Place => ({ role: 'DRIVER', name, presence });
const crew = (name?: string, presence?: Presence): Place => ({ role: 'CREW_MEMBER', name, presence });

/** The member is on a shift today, already answered, and on one on Saturday, not answered. */
export const WEEK: MadeUpShift[] = [
  {
    id: 'mon',
    date: '2026-12-21',
    places: [chief('Ana Rocha', 'COMING'), driver('Eva Couto', 'COMING'), crew(ME, 'COMING')],
  },
  {
    id: 'thu',
    date: TODAY,
    places: [chief('Ana Rocha', 'COMING'), driver('Bruno Lopes', 'COMING'), crew(ME, 'COMING'), crew()],
  },
  {
    id: 'thu-night',
    date: TODAY,
    night: true,
    places: [chief('Nuno Silva', 'COMING'), driver('João Pinto', 'UNCONFIRMED'), crew('Inês Moreira', 'COMING')],
  },
  {
    id: 'sat',
    date: '2026-12-26',
    places: [
      chief('Ana Rocha', 'COMING'),
      { ...driver('Duarte Matos', 'COMING'), tas: true },
      driver(),
      crew(ME, 'UNCONFIRMED'),
      crew('Filipe Simões', 'COMING'),
    ],
  },
  { id: 'sun', date: '2026-12-27', places: [chief(), driver('Bruno Lopes', 'COMING'), crew('Filipe Simões')] },
];

/** A shift with seven open places, of every role. */
export const SEVEN_OPEN: MadeUpShift[] = [
  { id: 'open', date: TODAY, places: [chief(), driver(), driver(), crew(), crew(), crew(), crew()] },
];

/** The corps, as GET /api/v1/members answers. */
const MEMBERS = [
  ['Ana Rocha', 'PROFESSIONAL', 'CREW_CHIEF', 'CREW_MEMBER'],
  ['Bruno Lopes', 'PROFESSIONAL', 'DRIVER'],
  ['Duarte Matos', 'PROFESSIONAL', 'DRIVER'],
  ['Eva Couto', 'VOLUNTEER', 'DRIVER', 'CREW_MEMBER'],
  ['Filipe Simões', 'VOLUNTEER', 'CREW_MEMBER'],
  ['Gil Nunes', 'VOLUNTEER', 'DRIVER', 'CREW_MEMBER'],
  ['Inês Moreira', 'VOLUNTEER', 'DRIVER', 'CREW_MEMBER'],
  ['João Pinto', 'PROFESSIONAL', 'DRIVER', 'CREW_MEMBER'],
  ['Nuno Silva', 'PROFESSIONAL', 'CREW_CHIEF'],
  ['Sofia Lemos', 'VOLUNTEER', 'CREW_MEMBER'],
  ['Tiago Vaz', 'PROFESSIONAL', 'DRIVER', 'CREW_MEMBER'],
].map(([fullName, serviceType, ...functions]) => ({ id: idOf(fullName), fullName, serviceType, functions }));

const COLLEAGUE = { id: 'm-carla-antunes', name: 'Carla Antunes' };

/** Whom the eligibility worker refuses in the candidate checks, and the rule. */
const REFUSED: Record<string, string> = { 'Eva Couto': 'RN06', 'Gil Nunes': 'RN08', 'João Pinto': 'RN05' };

function idOf(name: string): string {
  return `m-${name.toLowerCase().replaceAll(' ', '-')}`;
}

function toPiquete({ id, date, night, places }: MadeUpShift, me: { id: string; name: string }): object {
  const next = new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return {
    id,
    dutyDate: date,
    period: night ? 'NIGHT' : 'DAY',
    startsAt: night ? `${date}T20:00:00Z` : `${date}T08:00:00Z`,
    endsAt: night ? `${next}T08:00:00Z` : `${date}T20:00:00Z`,
    minimumCrew: places.length,
    slots: places.map(({ role, name, presence, tas }, index) => ({
      id: `${id}-${index}`,
      role,
      status: name ? 'FILLED' : 'OPEN',
      requiresTas: tas ?? false,
      memberId: name === ME ? me.id : name ? idOf(name) : null,
      memberName: name === ME ? me.name : (name ?? null),
      presenceStatus: name ? (presence ?? 'UNCONFIRMED') : null,
    })),
  };
}

export interface Answers {
  week?: MadeUpShift[];
  later?: Record<string, MadeUpShift[]>; // Other weeks, as "2026-W53"; those not here have no shifts
  staleRisk?: boolean; // The fire risk is 20 hours old: its notice shows
  professional?: boolean; // Who is signed in; a volunteer registers no extra hours (SCRUM-84)
}

/**
 * Opens the Schedule on the made-up week, signed in. Returns the writes the page asks for ("POST slots/sat-3/presence
 * {...}"), as they happen; an answer to a shift is kept until the page is closed, as the API would.
 */
export async function openWeek(
  page: Page,
  who: 'Synthetic Member' | 'Synthetic Supervisor',
  { week = WEEK, later = {}, staleRisk = false, professional = false }: Answers = {},
): Promise<string[]> {
  const shifts = structuredClone(week);
  const sent: string[] = [];
  let me = COLLEAGUE;
  await page.clock.setFixedTime(NOW);

  await page.route('**/api/v1/auth/mock-sign-in', async (route) => {
    const response = await route.fetch();
    const session = (await response.json()) as { memberId: string };
    me = who === 'Synthetic Member' ? { id: session.memberId, name: who } : COLLEAGUE;
    await route.fulfill({ response });
  });
  await page.route('**/api/v1/piquetes?week=*', (route) => {
    const asked = new URL(route.request().url()).searchParams.get('week')!;
    const of = asked === '2026-W52' ? shifts : (later[asked] ?? []);
    return route.fulfill({ json: of.map((shift) => toPiquete(shift, me)) });
  });
  await page.route('**/api/v1/members/*/cover-balance', (route) =>
    route.fulfill({ json: { given: 3, received: 1, hidden: false, since: '2025-12-24T10:00:00Z' } }),
  );
  await page.route('**/api/v1/schedule-drafts/*', (route) => {
    const write = route.request().method();
    return write === 'GET'
      ? route.fulfill({ status: 404 })
      : route.fulfill(write === 'PUT' ? { json: route.request().postDataJSON() } : { status: 204 });
  });
  await page.route('**/api/v1/slots/*/presence', (route) => {
    const slotId = new URL(route.request().url()).pathname.split('/').at(-2)!;
    const { decision } = route.request().postDataJSON() as { decision: string };
    sent.push(`${slotId} ${decision}`);
    const cut = slotId.lastIndexOf('-');
    const place = shifts.find((shift) => shift.id === slotId.slice(0, cut))!.places[Number(slotId.slice(cut + 1))];
    if (decision === 'COMING') {
      place.presence = 'COMING';
    } else {
      place.name = undefined;
      place.presence = undefined;
    }
    const freed = decision !== 'COMING';
    return route.fulfill({
      status: 202,
      json: { slotId, presenceStatus: decision, slotStatus: freed ? 'OPEN' : 'FILLED', slotFreed: freed },
    });
  });
  await page.route(
    (url) => url.pathname === '/api/v1/members',
    (route) => route.fulfill({ json: MEMBERS }),
  );
  await page.route(
    (url) => /^\/api\/v1\/members\/[^/]+$/.test(url.pathname),
    (route) => route.fulfill({ json: { ...me, serviceType: professional ? 'PROFESSIONAL' : 'VOLUNTEER' } }),
  );
  await page.route('**/api/v1/candidate-checks', (route) => {
    const { role } = route.request().postDataJSON() as { role: string };
    const candidates = MEMBERS.filter((member) => member.functions.includes(role)).map(({ id, fullName }) => ({
      memberId: id,
      result: REFUSED[fullName] ? 'INELIGIBLE' : 'ELIGIBLE',
      rules: REFUSED[fullName] ? [REFUSED[fullName]] : [],
    }));
    return route.fulfill({ json: { id: `check-${role}`, status: 'DONE', candidates } });
  });
  await page.route('**/api/v1/risk/today', (route) =>
    route.fulfill({
      json: {
        dico: '1312',
        rcm: 4,
        fetchedAt: staleRisk ? '2026-12-23T14:00:00Z' : `${TODAY}T07:00:00Z`,
        dataAgeHours: staleRisk ? 20 : 3,
        source: 'IPMA',
        assumedHigher: staleRisk,
      },
    }),
  );
  await signIn(page, who);
  await expect(page.locator('output.week-status')).not.toBeEmpty();
  if (week.length > 0) {
    await expect(page.locator('.shift-card, .none-mine').first()).toBeVisible();
  }
  return sent;
}
