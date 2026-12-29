/**
 * The command run against a small copy of the API in memory (SCRUM-217). Run by hand, in about 15 seconds:
 *   node --test tools/demo-data/fill.test.mjs
 * The copy does not check the eligibility rules: that is seen by running the command on the Compose stack.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { checkAddress, fill, MEMBERS } from './fill.mjs';

const TUESDAY = new Date('2026-12-29T10:00:00Z');
const quiet = { now: TUESDAY, log: () => {} };
const servers = [];

const lisbon = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' });
const dayOf = (instant) => lisbon.format(new Date(instant)).slice(0, 10);

/**
 * Members, published weeks, drafts and who can't come, and a list of every request. `refuse` makes the rules refuse a
 * member. As the API does, it takes no shift on a day before today.
 */
async function escala({ refuse, now = TUESDAY } = {}) {
  const state = { members: [], weeks: {}, drafts: {}, away: [], requests: [], refuse };
  const seeded = ['Synthetic Admin', 'Synthetic Supervisor'].map((fullName) => ({ id: fullName, fullName }));
  const publications = [];
  const slots = (shift) => shift.crew.map((_, i) => ({ memberId: shift.assigned[i]?.memberId ?? null }));

  function answer(method, path, body, who) {
    const [, resource, id] = path.split('?')[0].split('/');
    const week = new URLSearchParams(path.split('?')[1]).get('week');
    switch (`${method} /${resource}`) {
      case 'GET /auth': return [200, [...seeded, ...state.members]];
      case 'POST /auth': return [200, { token: body.memberId }];
      case 'GET /members': return who === 'Synthetic Admin' ? [200, state.members] : [403, {}];
      case 'POST /members': return [201, state.members[state.members.push({ id: `id-${body.fullName}`, ...body }) - 1]];
      case 'GET /piquetes': return [200, (state.weeks[week] ?? []).map((shift) => ({ slots: slots(shift) }))];
      case 'GET /schedule-drafts': return state.drafts[id] ? [200, state.drafts[id]] : [404, {}];
      case 'PUT /schedule-drafts': return [200, (state.drafts[id] = body)];
      case 'GET /unavailabilities': return [200, state.away.filter(({ memberId }) => memberId === who)];
      case 'POST /unavailabilities': return [201, state.away[state.away.push({ memberId: who, ...body }) - 1]];
      case 'POST /schedule-publications':
        if (body.shifts.some(({ dutyDate }) => dutyDate < dayOf(now))) {
          return [400, { errors: [{ field: 'shifts[0].dutyDate', code: 'in_the_past' }] }];
        }
        return [202, { id: publications.push(body) - 1, status: 'CHECKING' }];
      case 'GET /schedule-publications': {
        const asked = publications[id];
        const memberId = `id-${state.refuse}`;
        const shift = asked.shifts.find(({ assigned }) => assigned.some((each) => each.memberId === memberId));
        if (shift) {
          return [200, { id, status: 'BLOCKED', conflicts: [{ type: 'INELIGIBLE', dutyDate: shift.dutyDate, memberId, rules: ['RN06'] }] }];
        }
        state.weeks[asked.week] = asked.shifts;
        return [200, { id, status: 'PUBLISHED', conflicts: [] }];
      }
      default: return [500, {}];
    }
  }

  const server = createServer(async (request, response) => {
    let text = '';
    for await (const part of request) text += part;
    const path = request.url.replace('/api/v1', '');
    state.requests.push(`${request.method} ${path}`);
    const [status, body] = answer(request.method, path, text && JSON.parse(text), request.headers.authorization?.replace('Bearer ', ''));
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  return { state, address: `http://127.0.0.1:${server.address().port}` };
}

/** What a run wrote: signing in and reading do not count. */
const written = ({ requests }) => requests.filter((each) => !each.startsWith('GET ') && !each.startsWith('POST /auth'));

afterEach(() => servers.splice(0).forEach((server) => server.close()));

test('TC-SCRUM-217-01 one run gives twelve members, this week and the next one published, and one with a place to fill', async () => {
  const { state, address } = await escala();
  assert.deepEqual(await fill(address, quiet), { created: 12, published: '2027-W01', prepared: '2027-W02' });

  assert.equal(state.members.length, 12);
  assert.deepEqual(state.members.filter(({ fullName }) => !fullName.endsWith(' Demo')), [], 'a name that does not say it is invented');
  for (const functionName of ['CREW_CHIEF', 'DRIVER', 'CREW_MEMBER']) {
    assert.ok(state.members.some(({ functions }) => functions.includes(functionName)), functionName);
  }
  assert.ok(state.members.filter(({ functions }) => functions.includes('DRIVER')).every(({ licences }) => licences.length === 1));
  assert.deepEqual([...new Set(state.members.map(({ serviceType }) => serviceType))].sort(), ['PROFESSIONAL', 'VOLUNTEER']);
  assert.ok(state.members.some(({ certifications }) => certifications.length === 1));

  const free = (shifts) => shifts.flatMap(({ crew, assigned }) => crew.slice(assigned.length)).length;
  assert.deepEqual(Object.keys(state.weeks), ['2026-W53', '2027-W01']);
  assert.equal(free(Object.values(state.weeks).flat()), 0);
  assert.equal(free(state.drafts['2027-W02'].shifts), 1);
  // for that place, somebody said they can't come; the volunteers can't either, because of the 12 h
  const [sunday] = state.drafts['2027-W02'].shifts.filter(({ assigned }) => assigned.length === 0);
  assert.equal(state.away.length, 1);
  assert.equal(state.away[0].memberId, 'id-Delta Demo');
  assert.ok(state.away[0].startsAt <= sunday.startsAt && state.away[0].endsAt >= sunday.endsAt);
  // the PWA publishes a prepared shift as a new one only with such a key; with another, the API answers 400
  assert.deepEqual(state.drafts['2027-W02'].shifts.map(({ key }) => key), ['new-1', 'new-2', 'new-3']);
});

test('TC-SCRUM-217-02 a second run writes nothing', async () => {
  const { state, address } = await escala();
  await fill(address, quiet);
  const before = structuredClone(state);
  state.requests.length = 0;

  assert.deepEqual(await fill(address, quiet), { created: 0, published: '2027-W01', prepared: '2027-W02' });
  assert.deepEqual(written(state), []);
  const all = ({ members, weeks, drafts, away }) => [members, weeks, drafts, away];
  assert.deepEqual(all(state), all(before));
});

test('TC-SCRUM-217-03 a run that stopped halfway is finished by the next one, and a week in use is left alone', async () => {
  const { state, address } = await escala({ refuse: 'Hotel Demo' });
  await assert.rejects(fill(address, quiet), /2026-W53 was not published \(BLOCKED\)[^]*2026-12-30: Hotel Demo, RN06/);
  assert.deepEqual([state.weeks, state.drafts], [{}, {}]);

  state.refuse = undefined;
  state.weeks['2027-W01'] = [{ crew: [{}], assigned: [{ memberId: 'someone else' }] }];
  const others = structuredClone(state.weeks['2027-W01']);
  assert.deepEqual(await fill(address, quiet), { created: 0, published: '2027-W02', prepared: '2027-W03' });
  assert.deepEqual(state.weeks['2027-W01'], others);

  // stopped after the member said they can't come and before the draft was saved: they do not say it twice
  state.drafts = {};
  assert.equal((await fill(address, quiet)).prepared, '2027-W03');
  assert.equal(state.away.length, 1);
});

test('TC-SCRUM-217-04 an address that is not this computer is refused before anything is sent', async () => {
  const { state, address } = await escala();
  const port = new URL(address).port;
  const elsewhere = ['https://escala.example.org', 'http://localhost.example.org', `http://localhost:${port}@escala.example.org`, 'http://192.168.1.20:8000', 'http://0.0.0.0:8000', 'http://escala-api:8080'];
  for (const wrong of elsewhere) {
    assert.throws(() => checkAddress(wrong), /is not this computer\. Nothing was sent/, wrong);
    assert.throws(() => checkAddress(wrong, 'other.example.org'), /is not this computer/, `${wrong}, with another host allowed`);
  }
  assert.throws(() => checkAddress('localhost:8000'), /is not an address of Escala/);
  assert.equal(checkAddress('https://escala.example.org/x', 'escala.example.org'), 'https://escala.example.org');
  for (const here of ['http://localhost:8000', 'http://127.0.0.1', 'http://[::1]:8000']) {
    assert.equal(checkAddress(here), here);
  }

  // the command itself: the message, no stack trace, and an exit code that a script can see
  const command = promisify(execFile)(process.execPath, [fileURLToPath(new URL('fill.mjs', import.meta.url)), elsewhere[0]]);
  await assert.rejects(command, ({ code, stderr }) => code === 1 && stderr.startsWith('Stopped: escala.example.org') && !stderr.includes('    at '));
  assert.deepEqual(state.requests, []);
});

test('TC-SCRUM-217-05 an address on this computer that leads to another one is not followed', async () => {
  const { state, address } = await escala();
  const redirect = createServer((_, response) => response.writeHead(307, { Location: `${address}/api/v1/auth/mock-users` }).end());
  await new Promise((resolve) => redirect.listen(0, '127.0.0.1', resolve));
  servers.push(redirect);
  await assert.rejects(fill(`http://127.0.0.1:${redirect.address().port}`, quiet), /redirect/);
  assert.deepEqual(state.requests, []);
});

test('TC-SCRUM-217-06 whatever the day it runs, no shift is over and the hours are those of Lisbon', async () => {
  const days = { '2026-12-31T23:30:00Z': '2027-W01', '2027-01-03T23:59:00Z': '2027-W01', '2027-01-04T00:01:00Z': '2027-W02', '2027-03-23T12:00:00Z': '2027-W13', '2027-07-11T23:30:00Z': '2027-W29' };
  for (const [now, week] of Object.entries(days)) {
    const { state, address } = await escala({ now });
    const { published, prepared } = await fill(address, { ...quiet, now: new Date(now) });
    assert.equal(published, week, now);
    const shifts = [...Object.values(state.weeks).flat(), ...state.drafts[prepared].shifts];
    assert.ok(shifts.every(({ endsAt }) => Date.parse(endsAt) > Date.parse(now)), now);
    for (const { dutyDate, period, startsAt, endsAt } of shifts) {
      assert.equal(lisbon.format(new Date(startsAt)), `${dutyDate} ${period === 'DAY' ? '08:00' : '20:00'}`);
      assert.match(lisbon.format(new Date(endsAt)), period === 'DAY' ? new RegExp(`^${dutyDate} (17|18|20):00$`) : / 06:00$/);
    }
  }
});

test('TC-SCRUM-217-07 no two people have the same initials, made with the rule of the app', () => {
  // The rule itself, read from the app: a copy of it here could stay behind
  const app = readFileSync(new URL('../../apps/web/src/app/shared/person-circle.ts', import.meta.url), 'utf8');
  const [, rule] = app.match(/export (function initials\([^]*?\r?\n\})/);
  const initials = new Function(`return ${rule.replaceAll(': string', '')}`)();
  assert.equal(initials('Ana Maria Rocha'), 'AR');

  const names = [...MEMBERS.map(({ fullName }) => fullName), 'Synthetic Member', 'Synthetic Supervisor', 'Synthetic Admin'];
  assert.equal(new Set(names.map(initials)).size, names.length, names.map(initials).join(' '));
});

test('TC-SCRUM-217-08 of this week it publishes what is left, and says who is asked if they are coming', async () => {
  // the first run at each moment: the days of this week it publishes, and who the next shift to start asks
  const runs = {
    '2026-12-28T07:00:00Z': [[28, 29, 30, 30, 31, 1, 2, 2, 3], 'Monday 28 December, 08:00: Hotel Demo, Kilo Demo and Delta Demo'],
    // the night of Wednesday is not over, but the API takes no shift of yesterday
    '2026-12-31T02:00:00Z': [[31, 1, 2, 2, 3], 'Thursday 31 December, 08:00: November Demo and Golf Demo'],
    '2026-12-31T15:00:00Z': [[31, 1, 2, 2, 3], 'Friday 1 January, 08:00: Hotel Demo, Kilo Demo and Delta Demo'],
    '2026-12-31T18:00:00Z': [[1, 2, 2, 3], 'Friday 1 January, 08:00: Hotel Demo, Kilo Demo and Delta Demo'], // that of today is over
    '2027-01-02T12:00:00Z': [[2, 2, 3], 'Saturday 2 January, 20:00: India Demo, Tango Demo and Echo Demo'],
    '2027-01-03T18:00:00Z': [[], 'Monday 4 January, 08:00: Hotel Demo, Kilo Demo and Delta Demo'], // nothing is left of this week
  };
  for (const [now, [days, asked]] of Object.entries(runs)) {
    const { state, address } = await escala({ now });
    const said = [];
    await fill(address, { now: new Date(now), log: (line) => said.push(line) });
    assert.deepEqual((state.weeks['2026-W53'] ?? []).map(({ dutyDate }) => Number(dutyDate.slice(-2))).sort(), [...days].sort(), now);
    assert.ok(said.some((line) => line.includes(asked)), `${now}: ${said.join(' | ')}`);
    assert.equal(state.weeks['2027-W01'].length, 9, now);
  }
});

test('TC-SCRUM-217-09 this week is left alone when it already has a shift or a draft', async () => {
  const theirs = [{ crew: [{}], assigned: [{ memberId: 'someone else' }] }];
  for (const [weeks, drafts] of [[{ '2026-W53': theirs }, {}], [{}, { '2026-W53': { shifts: theirs } }]]) {
    const { state, address } = await escala();
    Object.assign(state.weeks, structuredClone(weeks));
    Object.assign(state.drafts, structuredClone(drafts));
    assert.deepEqual(await fill(address, quiet), { created: 12, published: '2027-W01', prepared: '2027-W02' });
    assert.deepEqual([state.weeks['2026-W53'], state.drafts['2026-W53']], [weeks['2026-W53'], drafts['2026-W53']]);
  }
});
