/**
 * Fills an empty Escala with a synthetic fire corps (SCRUM-217): twelve members, a published week and the next one
 * being prepared. Everything goes through the API, as the PWA does, so the rules check it: never into the database.
 *
 * It only adds what is missing, so it can run again: see README.md. No packages, only Node.js 22 or later.
 *
 *   node fill.mjs [address] [--allow-host <host>]       address: http://localhost:8000 when left out
 */
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WAIT_MS = 120_000;
const WEEKS_AHEAD = 8;

/** Something the person who ran the command can read and act on: printed without a stack trace. */
export class Stop extends Error {}

// ---- The corps. Every name starts with "Demo", so nobody takes it for a real person -------------------------------

const CHIEF = 'CREW_CHIEF';
const DRIVER = 'DRIVER';
const CREW = 'CREW_MEMBER';

const professional = (fullName, rank, functions, papers = []) => ({ fullName, rank, functions, papers, serviceType: 'PROFESSIONAL' });
const volunteer = (fullName, rank, functions, papers = []) => ({ fullName, rank, functions, papers, serviceType: 'VOLUNTEER' });

export const MEMBERS = [
  professional('Demo Chief A', 'SUB_CHIEF', [CHIEF], ['TAS']),
  volunteer('Demo Chief B', 'CHIEF', [CHIEF]),
  professional('Demo Driver A', 'FIREFIGHTER_1ST_CLASS', [DRIVER], ['C', 'TAS']),
  professional('Demo Driver B', 'FIREFIGHTER_2ND_CLASS', [DRIVER], ['C', 'TAS']),
  volunteer('Demo Driver C', 'FIREFIGHTER_2ND_CLASS', [DRIVER], ['C']),
  // A, B and C are the three of the principal journey: they have no shift in the published week
  professional('Demo Member A', 'FIREFIGHTER_3RD_CLASS', [CREW]),
  professional('Demo Member B', 'FIREFIGHTER_3RD_CLASS', [CREW]),
  professional('Demo Member C', 'FIREFIGHTER_3RD_CLASS', [CREW]),
  professional('Demo Member D', 'FIREFIGHTER_2ND_CLASS', [CREW], ['TAS']),
  volunteer('Demo Member E', 'FIREFIGHTER_3RD_CLASS', [CREW], ['TAS']),
  volunteer('Demo Member F', 'FIREFIGHTER_3RD_CLASS', [CREW]),
  volunteer('Demo Member G', 'TRAINEE', [CREW]),
];

// ---- The two weeks. day 0 is Monday; a shift that ends before it starts ends on the next day -----------------------

const place = (role, name, requiresTas = false) => ({ role, name, requiresTas });

/**
 * Follows the rules, so it can be published: a professional rests 24 h after a 12 h day and works at most 40 h a week;
 * a volunteer's shift is under 12 h, with at most 24 h a week and never two nights in a row. The same people can work
 * it two weeks running.
 */
const PUBLISHED_WEEK = [
  ...[0, 2, 4].map((day) => ({
    day, period: 'DAY', from: 8, to: 20,
    places: [place(CHIEF, 'Demo Chief A'), place(DRIVER, 'Demo Driver A'), place(CREW, 'Demo Member D', true)],
  })),
  ...[[1, 18, 'Demo Member F'], [3, 18, 'Demo Member G'], [5, 17, 'Demo Member F'], [6, 17, 'Demo Member G']].map(([day, to, name]) => ({
    day, period: 'DAY', from: 8, to,
    places: [place(DRIVER, 'Demo Driver B'), place(CREW, name)],
  })),
  ...[2, 5].map((day) => ({
    day, period: 'NIGHT', from: 20, to: 6,
    places: [place(CHIEF, 'Demo Chief B'), place(DRIVER, 'Demo Driver C'), place(CREW, 'Demo Member E', true)],
  })),
];

/**
 * The week of the principal journey: Sunday has nobody yet, and the week cannot be published until it has. For that
 * place some people can and some can't, for different reasons: the volunteers because of the 12 h, and AWAY because
 * they said so.
 */
const PREPARED_WEEK = [[1, 'Demo Member A'], [4, 'Demo Member B'], [6, null]].map(([day, name]) => ({
  day, period: 'DAY', from: 8, to: 20,
  places: [place(CREW, name)],
}));

const AWAY = 'Demo Member D';

// ---- Dates: days as "2027-01-04", hours as the clock shows them in Lisbon -------------------------------------------

const LISBON = 'Europe/Lisbon';

const addDays = (day, days) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

export function mondayOf(now) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: LISBON, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
}

/** The ISO week of a Monday, "2026-W53": its number and its year are those of its Thursday. */
export function isoWeek(monday) {
  const thursday = addDays(monday, 3);
  const year = thursday.slice(0, 4);
  const number = Math.floor((Date.parse(thursday) - Date.parse(`${year}-01-01`)) / (7 * DAY)) + 1;
  return `${year}-W${String(number).padStart(2, '0')}`;
}

/** The instant a day's hour starts in Lisbon, in winter or in summer. For the hours used here: 0 to 20. */
function at(day, hour) {
  const utc = Date.parse(day) + hour * HOUR;
  const shown = Number(new Intl.DateTimeFormat('en-GB', { timeZone: LISBON, hour: '2-digit', hourCycle: 'h23' }).format(utc));
  return new Date(utc - (shown - hour) * HOUR).toISOString();
}

const spoken = (day) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(day));

// ---- Where it may run -----------------------------------------------------------------------------------------------

/**
 * The address to fill, only when it is this computer or when its host was named on purpose. Called before anything is
 * sent: a wrong address changes nothing (AC3).
 */
export function checkAddress(address, allowHost) {
  let url;
  try {
    url = new URL(address);
  } catch {
    throw new Stop(`"${address}" is not an address. Example: http://localhost:8000`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Stop(`"${address}" is not an address of Escala. Example: http://localhost:8000`);
  }
  const host = url.hostname;
  const thisComputer = host === 'localhost' || host === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(host);
  if (!thisComputer && host !== allowHost) {
    throw new Stop(
      `Stopped: ${host} is not this computer. Nothing was sent and nothing was changed.\n` +
        `The demo data is for the Docker Compose stack on your computer. To fill ${host} on purpose, ` +
        `agree it first with whoever runs it, and add: --allow-host ${host}`,
    );
  }
  return url.origin;
}

// ---- The API --------------------------------------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function api(origin) {
  /** One request. The error says what the API refused, and never has the token. */
  async function send(token, method, path, body) {
    let response;
    try {
      response = await fetch(`${origin}/api/v1${path}`, {
        method,
        headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        redirect: 'error', // an address on this computer must not lead to another one
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      const why = error.cause?.code ?? error.cause?.message ?? error.name;
      throw Object.assign(new Stop(`${origin} did not answer (${why}).`), { notUp: Boolean(error.cause?.code) });
    }
    if (response.ok) {
      return response.json();
    }
    if (response.status === 404 && method === 'GET') {
      return null;
    }
    const { errors } = await response.json().catch(() => ({}));
    const why = errors?.map((error) => `${error.field} ${error.code}`).join(', ');
    throw Object.assign(new Stop(`${method} ${path} answered ${response.status}${why ? `: ${why}` : ''}.`), {
      notUp: [502, 503, 504].includes(response.status),
    });
  }

  /** The people of the sign-in screen. The first request, so it waits for a stack that is still starting. */
  async function users(log) {
    const deadline = Date.now() + WAIT_MS;
    for (let told = false; ; told = true) {
      try {
        const found = await send(null, 'GET', '/auth/mock-users');
        if (found === null) {
          throw new Stop(`${origin} answers, but it is not Escala.`);
        }
        return found;
      } catch (error) {
        if (!error.notUp || Date.now() > deadline) {
          throw error.notUp ? new Stop(`${error.message} Is Escala running? See "docker compose ps".`) : error;
        }
        if (!told) {
          log('Waiting for Escala to start…');
        }
        await sleep(2_000);
      }
    }
  }

  /** Requests as this person. */
  async function signIn(memberId) {
    const { token } = await send(null, 'POST', '/auth/mock-sign-in', { memberId });
    return (method, path, body) => send(token, method, path, body);
  }

  return { users, signIn };
}

// ---- What it adds ---------------------------------------------------------------------------------------------------

/** Registers the members that are not there yet. Returns the id of each one, by name, and how many are new. */
async function register(admin, monday) {
  const ids = new Map((await admin('GET', '/members')).map((member) => [member.fullName, member.id]));
  let created = 0;
  for (const { papers, ...member } of MEMBERS) {
    if (!ids.has(member.fullName)) {
      const expiresOn = addDays(monday, 2 * 365);
      const { id } = await admin('POST', '/members', {
        ...member,
        rosterStatus: 'ACTIVE_ROSTER',
        withinAgeLimit: true,
        contact: null,
        licences: papers.filter((paper) => paper === 'C').map((licenceClass) => ({ licenceClass, expiresOn })),
        certifications: papers.filter((paper) => paper === 'TAS').map((type) => ({ type, issuedOn: addDays(monday, -365), expiresOn })),
      });
      ids.set(member.fullName, id);
      created++;
    }
  }
  return { ids: new Map(MEMBERS.map(({ fullName }) => [fullName, ids.get(fullName)])), created };
}

/** A week as the PWA sends it, to publish or to save. The PWA knows a shift not published yet by its key, "new-1". */
function request({ week, monday }, shifts, ids) {
  return {
    week,
    shifts: shifts.map(({ day, period, from, to, places }, i) => {
      const dutyDate = addDays(monday, day);
      return {
        key: `new-${i + 1}`,
        id: null,
        dutyDate,
        period,
        startsAt: at(dutyDate, from),
        endsAt: at(to > from ? dutyDate : addDays(dutyDate, 1), to),
        crew: places.map(({ role, requiresTas }) => ({ role, count: 1, requiresTas })),
        assigned: places.filter(({ name }) => name).map(({ role, name, requiresTas }) => ({ role, memberId: ids.get(name), requiresTas })),
        ...(places.some(({ role }) => role === DRIVER) && { driverLicenceClass: 'C' }),
      };
    }),
  };
}

/** Says, as the member would, that they can't come on that day, unless they already did. */
async function cantCome(member, day) {
  const startsAt = at(day, 0);
  const said = await member('GET', '/unavailabilities');
  if (!said.some((period) => Date.parse(period.startsAt) === Date.parse(startsAt))) {
    await member('POST', '/unavailabilities', { startsAt, endsAt: at(addDays(day, 1), 0) });
  }
}

/** Publishes the week and waits for elegibilidade-worker to check every member on it. */
async function publish(supervisor, week, ids) {
  let publication = await supervisor('POST', '/schedule-publications', request(week, PUBLISHED_WEEK, ids));
  const deadline = Date.now() + WAIT_MS;
  while (publication.status === 'CHECKING') {
    if (Date.now() > deadline) {
      throw new Stop(`Week ${week.week} is still being checked. Is elegibilidade-worker running? Then run this again.`);
    }
    await sleep(500);
    publication = await supervisor('GET', `/schedule-publications/${publication.id}`);
  }
  if (publication.status !== 'PUBLISHED') {
    const names = new Map([...ids].map(([name, id]) => [id, name]));
    const refused = publication.conflicts.map(
      ({ type, dutyDate, memberId, rules }) => `  ${dutyDate}: ${names.get(memberId) ?? 'nobody'}, ${rules?.length ? rules.join(' ') : type}`,
    );
    throw new Stop([`Week ${week.week} was not published (${publication.status}). The rules refused:`, ...refused].join('\n'));
  }
}

/**
 * Fills the Escala at the address. The first empty week from the next one on is published, and the first empty one
 * after it is prepared. A week with any shift or any draft is never written to: publishing a week replaces it whole.
 */
export async function fill(address, { allowHost, now = new Date(), log = console.log } = {}) {
  const { users, signIn } = api(checkAddress(address, allowHost));
  const everyone = await users(log);
  const [admin, supervisor] = await Promise.all(
    ['Synthetic Admin', 'Synthetic Supervisor'].map((fullName) => {
      const user = everyone.find((each) => each.fullName === fullName);
      if (!user) {
        throw new Stop(`There is no "${fullName}" on the sign-in screen, so nothing was changed.`);
      }
      return signIn(user.id);
    }),
  );
  const thisMonday = mondayOf(now);

  const { ids, created } = await register(admin, thisMonday);
  log(`Members: ${created} registered, ${MEMBERS.length - created} already there.`);

  const demo = new Set(ids.values());
  const weeks = [];
  for (let ahead = 1; ahead <= WEEKS_AHEAD; ahead++) {
    const monday = addDays(thisMonday, 7 * ahead);
    const week = isoWeek(monday);
    const shifts = await supervisor('GET', `/piquetes?week=${week}`);
    const draft = await supervisor('GET', `/schedule-drafts/${week}`);
    weeks.push({
      week,
      monday,
      empty: shifts.length === 0 && draft === null,
      published: shifts.some(({ slots }) => slots.some(({ memberId }) => demo.has(memberId))),
      prepared: draft?.shifts.some(({ assigned }) => assigned?.some(({ memberId }) => demo.has(memberId))) ?? false,
    });
  }
  const firstEmpty = (from) => {
    const found = weeks.find(({ empty, monday }) => empty && monday > from);
    if (!found) {
      throw new Stop(`The next ${WEEKS_AHEAD} weeks all have shifts or a draft already, so no week was added.`);
    }
    return found;
  };
  const days = ({ week, monday }) => `${week}, ${spoken(monday)} to ${spoken(addDays(monday, 6))}`;

  let published = weeks.find((week) => week.published);
  if (published) {
    log(`Published week: already there (${days(published)}).`);
  } else {
    published = firstEmpty(thisMonday);
    await publish(supervisor, published, ids);
    log(`Published week: ${days(published)}.`);
  }

  let prepared = weeks.find((week) => week.prepared);
  if (prepared) {
    log(`Week being prepared: already there (${days(prepared)}).`);
  } else {
    prepared = firstEmpty(published.monday);
    await cantCome(await signIn(ids.get(AWAY)), addDays(prepared.monday, 6));
    await supervisor('PUT', `/schedule-drafts/${prepared.week}`, request(prepared, PREPARED_WEEK, ids));
    log(`Week being prepared: ${days(prepared)}. Sunday has nobody yet, and ${AWAY} can't come.`);
  }
  log('Done. Open Escala and choose "Synthetic Supervisor".');
  return { created, published: published.week, prepared: prepared.week };
}

// ---- The command ----------------------------------------------------------------------------------------------------

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'allow-host': { type: 'string' } } });
    if (positionals.length > 1) {
      throw new Stop('Give one address only.');
    }
    await fill(positionals[0] ?? 'http://localhost:8000', { allowHost: values['allow-host'] });
  } catch (error) {
    const expected = error instanceof Stop || error.code?.startsWith('ERR_PARSE_ARGS');
    console.error(expected ? error.message : error);
    process.exitCode = 1;
  }
}
