// The load, for k6 (SCRUM-190). run.mjs starts it: it puts SEED_BASE64, the synthetic people and the weeks to publish,
// in front of this text and sends both to the k6 container. The scenarios are described in README.md.
import http from 'k6/http';
import { sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { b64decode } from 'k6/encoding';
import exec from 'k6/execution';
import { Counter, Trend } from 'k6/metrics';

const BASE = 'http://web'; // The nginx of the web container, as for a browser
const SCENARIO = __ENV.SCENARIO;
const RATE = Number(__ENV.RATE); // People who arrive per second
const SECONDS = Number(__ENV.SECONDS);
const MAX_PEOPLE = Number(__ENV.MAX_PEOPLE); // At most this many waiting for an answer at once; the rest are dropped
const PUBLISH_EVERY_S = 10;
const GIVE_UP_AFTER_MS = 180000;

const SEED = () => JSON.parse(b64decode(SEED_BASE64, 'std', 's'));
const people = new SharedArray('people', () => SEED().people); // Read by everyone, on a shift or not
const declarers = new SharedArray('declarers', () => SEED().declarers); // Never on a shift, so no week is blocked
const weeks = new SharedArray('weeks', () => SEED().weeks);
const seed = new SharedArray('seed', () => [{ week: SEED().week, supervisor: SEED().supervisor, from: SEED().from }])[0];

const weekMs = new Trend('week_ms', true);
const openMs = new Trend('open_ms', true); // Both requests of opening the app, sent together
const declareMs = new Trend('declare_ms', true);
const publishMs = new Trend('publish_ms', true);
const requests = new Counter('load_requests'); // Without the supervisor's
const failures = new Counter('load_failures');
const answeredAt = new Trend('answered_at', true); // Since the start: its maximum is when the last answer came
const weekFailures = new Counter('week_failures');
const declareFailures = new Counter('declare_failures');
const failedAs = {}; // By status; 0 is no answer
for (const status of [0, 400, 401, 403, 404, 429, 500, 502, 503, 504]) failedAs[status] = new Counter(`failed_${status}`);
const published = new Counter('weeks_published');
const notPublished = new Counter('weeks_not_published');

// People arrive at a fixed rate whether or not the answers are quick, so a slow answer does not slow the load down
const arrivals = (action) => ({
  executor: 'constant-arrival-rate',
  exec: action,
  rate: RATE,
  timeUnit: '1s',
  duration: `${SECONDS}s`,
  preAllocatedVUs: Math.min(MAX_PEOPLE, Math.max(20, RATE)),
  maxVUs: MAX_PEOPLE,
  gracefulStop: '90s', // Longer than a request may take, so the slowest answers count too
});

const scenarios = {};
if (SCENARIO !== 'unavailability') scenarios.week = arrivals('openWeek');
if (SCENARIO !== 'week') scenarios.unavailability = arrivals('declare');
if (SCENARIO === 'publish') {
  scenarios.supervisor = {
    executor: 'shared-iterations',
    exec: 'publishWeeks',
    vus: 1,
    iterations: 1,
    startTime: '5s',
    maxDuration: `${SECONDS + 200}s`,
  };
}

export const options = {
  scenarios,
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max', 'count'],
};

const as = (token, extra) => ({
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  ...extra,
});

const count = (answer, expected, failed) => {
  requests.add(1);
  answeredAt.add(exec.instance.currentTestRunDuration);
  if (answer.status !== expected) {
    failures.add(1);
    failedAs[answer.status]?.add(1);
    failed?.add(1);
  }
};

/** A member opens Escala: the week and the bell, together, as the PWA asks for them (the app itself is on the phone). */
export function openWeek() {
  const person = people[exec.scenario.iterationInTest % people.length];
  const params = as(person.token, { responseType: 'none' });
  const started = Date.now();
  const [week, bell] = http.batch([
    ['GET', `${BASE}/api/v1/piquetes?week=${seed.week}`, null, params],
    ['GET', `${BASE}/api/v1/notifications`, null, params],
  ]);
  openMs.add(Date.now() - started);
  weekMs.add(week.timings.duration);
  count(week, 200, weekFailures);
  count(bell, 200);
}

/** A member says when they can't come: four hours, on one of the next 100 days. */
export function declare() {
  const i = exec.scenario.iterationInTest;
  const person = declarers[i % declarers.length];
  const startsAt = seed.from + (i % 100) * 86400000 + (i % 20) * 3600000;
  const body = {
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(startsAt + 4 * 3600000).toISOString(),
  };
  const answer = http.post(`${BASE}/api/v1/unavailabilities`, JSON.stringify(body), as(person.token));
  declareMs.add(answer.timings.duration);
  count(answer, 201, declareFailures);
}

/** The supervisor publishes a full week every 10 s, or when the one before is done, and follows it as the PWA does. */
export function publishWeeks() {
  const begun = Date.now();
  const params = as(seed.supervisor);
  for (let i = 0; i < weeks.length && Date.now() - begun < (SECONDS - 10) * 1000; i++) {
    const started = Date.now();
    const sent = http.post(`${BASE}/api/v1/schedule-publications`, JSON.stringify(weeks[i]), params);
    let status = sent.status === 202 ? 'CHECKING' : `HTTP ${sent.status}`;
    while (status === 'CHECKING' && Date.now() - started < GIVE_UP_AFTER_MS) {
      sleep(1);
      const now = http.get(`${BASE}/api/v1/schedule-publications/${sent.json('id')}`, params);
      if (now.status === 200) status = now.json('status');
    }
    if (status === 'PUBLISHED') {
      published.add(1);
      publishMs.add(Date.now() - started);
    } else {
      notPublished.add(1);
      console.error(`week ${weeks[i].week}: ${status}`);
    }
    sleep(Math.max(0, PUBLISH_EVERY_S - (Date.now() - started) / 1000));
  }
}

export const handleSummary = (data) => ({ stdout: JSON.stringify(data.metrics) });
