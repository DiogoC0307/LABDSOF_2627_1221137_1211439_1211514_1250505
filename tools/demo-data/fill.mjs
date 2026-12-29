/**
 * Fills an empty Escala with a synthetic fire corps (SCRUM-217): twelve members, this week and the next one published,
 * and one being prepared. Everything goes through the API, as the PWA does, so the rules check it: never into the
 * database.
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

// ---- The corps ------------------------------------------------------------------------------------------------------
// The words of the radio alphabet, so the circles of a shift differ, with "Demo", so nobody takes them for real people.
// Juliett, Lima, Mike, Oscar, Romeo and Victor are skipped, as they read as the name of a person.

const CHIEF = 'CREW_CHIEF';
const DRIVER = 'DRIVER';
const CREW = 'CREW_MEMBER';

const professional = (fullName, rank, functions, papers = []) => ({ fullName, rank, functions, papers, serviceType: 'PROFESSIONAL' });
const volunteer = (fullName, rank, functions, papers = []) => ({ fullName, rank, functions, papers, serviceType: 'VOLUNTEER' });

export const MEMBERS = [
  // The three of the principal journey: they have no shift in the published weeks
  professional('Alfa Demo', 'FIREFIGHTER_3RD_CLASS', [CREW]),
  professional('Bravo Demo', 'FIREFIGHTER_3RD_CLASS', [CREW]),
  professional('Charlie Demo', 'FIREFIGHTER_3RD_CLASS', [CREW]),
  professional('Delta Demo', 'FIREFIGHTER_2ND_CLASS', [CREW], ['TAS']),
  volunteer('Echo Demo', 'FIREFIGHTER_3RD_CLASS', [CREW], ['TAS']),
  volunteer('Foxtrot Demo', 'FIREFIGHTER_3RD_CLASS', [CREW]),
  volunteer('Golf Demo', 'TRAINEE', [CREW]),
  professional('Hotel Demo', 'SUB_CHIEF', [CHIEF], ['TAS']),
  volunteer('India Demo', 'CHIEF', [CHIEF]),
  professional('Kilo Demo', 'FIREFIGHTER_1ST_CLASS', [DRIVER], ['C', 'TAS']),
  professional('November Demo', 'FIREFIGHTER_2ND_CLASS', [DRIVER], ['C', 'TAS']),
  volunteer('Tango Demo', 'FIREFIGHTER_2ND_CLASS', [DRIVER], ['C']),
];

// ---- The weeks. day 0 is Monday; a shift that ends before it starts ends on the next day ---------------------------

const place = (role, name, requiresTas = false) => ({ role, name, requiresTas });

/**
 * Follows the rules, so it can be published: a professional rests 24 h after a 12 h day and works at most 40 h a week;
 * a volunteer's shift is under 12 h, with at most 24 h a week and never two nights in a row. The same people can work
 * it two weeks running.
 */
const PUBLISHED_WEEK = [
  ...[0, 2, 4].map((day) => ({
    day, period: 'DAY', from: 8, to: 20,
    places: [place(CHIEF, 'Hotel Demo'), place(DRIVER, 'Kilo Demo'), place(CREW, 'Delta Demo', true)],
  })),
  ...[[1, 18, 'Foxtrot Demo'], [3, 18, 'Golf Demo'], [5, 17, 'Foxtrot Demo'], [6, 17, 'Golf Demo']].map(([day, to, name]) => ({
    day, period: 'DAY', from: 8, to,
    places: [place(DRIVER, 'November Demo'), place(CREW, name)],
  })),
  ...[2, 5].map((day) => ({
    day, period: 'NIGHT', from: 20, to: 6,
    places: [place(CHIEF, 'India Demo'), place(DRIVER, 'Tango Demo'), place(CREW, 'Echo Demo', true)],
  })),
];

/**
 * The week of the principal journey: Sunday has nobody yet, and the week cannot be published until it has. For that
 * place some people can and some can't, for different reasons: the volunteers because of the 12 h, and AWAY because
 * they said so.
 */
const PREPARED_WEEK = [[1, 'Alfa Demo'], [4, 'Bravo Demo'], [6, null]].map(([day, name]) => ({
  day, period: 'DAY', from: 8, to: 20,
  places: [place(CREW, name)],
}));

const AWAY = 'Delta Demo';

// ---- Dates: days as "2027-01-04", hours as the clock shows them in Lisbon -------------------------------------------

const LISBON = 'Europe/Lisbon';

const addDays = (day, days) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);

const dayOf = (now) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: LISBON, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export function mondayOf(now) {
  const today = dayOf(now);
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

/** The day a shift belongs to in the week of that Monday, and when it starts and ends. */
function times(monday, { day, from, to }) {
  const dutyDate = addDays(monday, day);
  return { dutyDate, startsAt: at(dutyDate, from), endsAt: at(to > from ? dutyDate : addDays(dutyDate, 1), to) };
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
    shifts: shifts.map(({ period, places, ...shift }, i) => ({
      key: `new-${i + 1}`,
      id: null,
      period,
      ...times(monday, shift),
      crew: places.map(({ role, requiresTas }) => ({ role, count: 1, requiresTas })),
      assigned: places.filter(({ name }) => name).map(({ role, name, requiresTas }) => ({ role, memberId: ids.get(name), requiresTas })),
      ...(places.some(({ role }) => role === DRIVER) && { driverLicenceClass: 'C' }),
    })),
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

/** Publishes the shifts in that week and waits for elegibilidade-worker to check every member on them. */
async function publish(supervisor, week, shifts, ids) {
  let publication = await supervisor('POST', '/schedule-publications', request(week, shifts, ids));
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
 * Fills the Escala at the address. What is left of this week is published, if it is empty; so is the first empty week
 * from the next one on, and the first empty one after it is prepared. A week with any shift or any draft is never
 * written to: publishing a week replaces it whole.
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
  for (let ahead = 0; ahead <= WEEKS_AHEAD; ahead++) {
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
  const thisWeek = weeks.shift();
  const firstEmpty = (from) => {
    const found = weeks.find(({ empty, monday }) => empty && monday > from);
    if (!found) {
      throw new Stop(`The next ${WEEKS_AHEAD} weeks all have shifts or a draft already, so no week was added.`);
    }
    return found;
  };
  const days = ({ week, monday }) => `${week}, ${spoken(monday)} to ${spoken(addDays(monday, 6))}`;

  const soon = []; // The shifts of this run that start in the next 24 hours: the API asks their members if they come
  const publishWeek = async (week, shifts) => {
    await publish(supervisor, week, shifts, ids);
    const until = now.getTime() + DAY;
    soon.push(
      ...shifts
        .map((shift) => ({ ...shift, ...times(week.monday, shift) }))
        .filter(({ startsAt }) => Date.parse(startsAt) > now && Date.parse(startsAt) <= until),
    );
  };

  // The API takes a shift of today that has started, but none on a day before
  const left = PUBLISHED_WEEK.filter((shift) => {
    const { dutyDate, endsAt } = times(thisMonday, shift);
    return dutyDate >= dayOf(now) && Date.parse(endsAt) > now;
  });
  if (!thisWeek.empty) {
    log(`This week: ${thisWeek.published ? 'already there' : 'it has shifts or a draft, so it was left alone'} (${days(thisWeek)}).`);
  } else if (left.length === 0) {
    log(`This week: nothing is left of it (${days(thisWeek)}).`);
  } else {
    await publishWeek(thisWeek, left);
    log(`This week: published from today on (${days(thisWeek)}).`);
  }

  let published = weeks.find((week) => week.published);
  if (published) {
    log(`Published week: already there (${days(published)}).`);
  } else {
    published = firstEmpty(thisMonday);
    await publishWeek(published, PUBLISHED_WEEK);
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
  if (soon.length > 0) {
    log('Within a minute, Escala asks these members if they are coming:');
    for (const { dutyDate, from, places } of soon.sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
      const names = new Intl.ListFormat('en-GB').format(places.map(({ name }) => name));
      log(`  ${spoken(dutyDate)}, ${String(from).padStart(2, '0')}:00: ${names}`);
    }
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
