// Load test of Escala on this repository's Docker Compose stack (SCRUM-190). How to run it, what it measures and the
// options: README.md. Needs Docker and Node.js 22, no packages. Synthetic data only; never point it at dev, QA or prod.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { values: options } = parseArgs({
  options: {
    levels: { type: 'string', default: '100,300,600' }, // People who arrive per second
    scenarios: { type: 'string', default: 'week,unavailability,publish' },
    rounds: { type: 'string', default: '3' },
    seconds: { type: 'string', default: '60' }, // Each run
    'max-people': { type: 'string', default: '2000' },
    out: { type: 'string', default: path.join(HERE, 'results', 'latest.json') },
    continue: { type: 'boolean', default: false }, // Keep the complete rounds of --out, and do the others
  },
});
const LEVELS = options.levels.split(',').map(Number);
const SCENARIOS = options.scenarios.split(',');
const ROUNDS = Number(options.rounds);
const SECONDS = Number(options.seconds);

const K6 = 'grafana/k6:1.8.3';
const PROJECT = 'escala-load';
const API = 'http://localhost:18080';
const DAY = 86400000;
const HOUR = 3600000;

// Its own project and ports, so it never touches a stack that is already there
const env = {
  ...process.env,
  WEB_PORT: '18000',
  ESCALA_API_PORT: '18080',
  ELEGIBILIDADE_WORKER_PORT: '18081',
  ESCALA_DB_PORT: '18432',
  ELEGIBILIDADE_DB_PORT: '18433',
  RABBITMQ_PORT: '18672',
  RABBITMQ_UI_PORT: '18673',
  IPMA_SIM_PORT: '18090',
  IPMA_BASE_URL: 'http://ipma-sim:8090', // The simulator of tools/ipma-sim: the real service is never called
  AI_ENABLED: 'false',
  JAVA_TOOL_OPTIONS: '',
  OTEL_JAVAAGENT_ENABLED: 'false',
};
delete env.CLAUDE_CODE_OAUTH_TOKEN;

const say = (text) => console.log(`${new Date().toISOString().slice(11, 19)} ${text}`);

// ---- Docker ---------------------------------------------------------------------------------------------------------
function docker(args, { show = false } = {}) {
  const done = spawnSync('docker', args, {
    cwd: REPO,
    env,
    encoding: 'utf8',
    maxBuffer: 1e8,
    stdio: show ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'],
  });
  if (done.status !== 0) throw new Error(`docker ${args.slice(0, 4).join(' ')}: ${done.stderr ?? done.error ?? done.status}`);
  return done.stdout?.trim() ?? '';
}
const compose = (args, how) => docker(['compose', '-p', PROJECT, '--profile', 'evaluation', ...args], how);
const lines = (text) => text.split('\n').filter(Boolean);
const start = () => compose(['up', '-d', '--build', '--wait', '--quiet-pull']);
/** Removes this test's stack and its data, and only that one. */
function clean() {
  compose(['down', '-v', '--remove-orphans']);
  const left = docker(['volume', 'ls', '-q', '--filter', `label=com.docker.compose.project=${PROJECT}`]);
  if (left) throw new Error(`volumes left: ${left}`);
}
const others = () => lines(docker(['ps', '--format', '{{.Names}}'])).filter((name) => !name.startsWith(PROJECT));
// Another Escala stack would take CPU from this one: no run is measured beside it
const otherEscala = (names) => names.filter((name) => !name.startsWith(PROJECT) && /escala-api|elegibilidade-worker/.test(name));
const short = (name) => name.replace(`${PROJECT}-`, '').replace(/-1$/, '');

/** CPU (100 = one core) and memory of every container, ours or not, about every 5 s until stop() is called. */
function watchContainers() {
  let running = true;
  const seen = {};
  const loop = (async () => {
    while (running) {
      const text = await new Promise((done) => {
        const child = spawn('docker', ['stats', '--no-stream', '--format', '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}']);
        let out = '';
        child.stdout.on('data', (chunk) => (out += chunk));
        child.on('close', () => done(out));
      });
      for (const line of lines(text)) {
        const [name, cpu, memory] = line.trim().split('\t');
        (seen[name] ??= []).push({ cpu: Number.parseFloat(cpu), mib: mebibytes(memory) });
      }
      if (running) await sleep(2500);
    }
  })();
  return async () => {
    running = false;
    await loop;
    const usage = Object.entries(seen).map(([name, all]) => ({
      name,
      cpuMean: Math.round(all.reduce((sum, one) => sum + one.cpu, 0) / all.length),
      cpuMax: Math.round(Math.max(...all.map((one) => one.cpu))),
      mibMax: Math.round(Math.max(...all.map((one) => one.mib))),
    }));
    // Another Escala stack, or anything else that worked during the run
    const busy = usage.filter(({ name, cpuMean, cpuMax }) => !name.startsWith(PROJECT) && (cpuMean > 5 || cpuMax > 25));
    return {
      usage: Object.fromEntries(usage.map(({ name, ...numbers }) => [short(name), numbers])),
      beside: [...new Set([...otherEscala(Object.keys(seen)), ...busy.map(({ name }) => name)])],
    };
  };
}
function mebibytes(text) {
  const [, number, unit] = /([\d.]+)\s*(\w+)/.exec(text) ?? [];
  return Number(number) * ({ GiB: 1024, MiB: 1, KiB: 1 / 1024 }[unit] ?? 0);
}

// ---- This computer --------------------------------------------------------------------------------------------------
function cpuTimes() {
  let busy = 0;
  let total = 0;
  for (const { times } of os.cpus()) {
    const all = Object.values(times).reduce((a, b) => a + b);
    total += all;
    busy += all - times.idle;
  }
  return { busy, total };
}
const cpuSince = (before) => {
  const now = cpuTimes();
  return Math.round((100 * (now.busy - before.busy)) / (now.total - before.total));
};
const BUSY = 25; // % of the whole computer, with this test at rest
const BUSY_ELSEWHERE = 33; // % during a run that our containers do not explain; 10 to 28 with nothing else running
async function cpuNow() {
  const before = cpuTimes();
  await sleep(5000);
  return cpuSince(before);
}
/** Waits for a quiet computer, and says how busy it was just before the run. */
async function quiet() {
  for (;;) {
    const escala = otherEscala(others());
    const cpu = await cpuNow();
    if (escala.length === 0 && cpu < BUSY) return cpu;
    say(`waiting: computer at ${cpu}% CPU${escala.length ? `, another Escala stack is running (${escala.join(', ')})` : ''}`);
    await sleep(15000);
  }
}

// ---- Metrics of escala-api (/actuator/prometheus) -------------------------------------------------------------------
async function scrape() {
  const answer = await fetch(`${API}/actuator/prometheus`);
  if (!answer.ok) throw new Error(`metrics: ${answer.status}`);
  return lines(await answer.text())
    .filter((line) => !line.startsWith('#'))
    .map((line) => {
      const [, name, labels, value] = /^(\w+)(\{.*\})? (\S+)/.exec(line);
      return { name, labels: labels ?? '', value: Number(value) };
    });
}
const total = (samples, name, label = '') =>
  samples.filter((s) => s.name === name && s.labels.includes(label)).reduce((sum, s) => sum + s.value, 0);
/** Cumulative counts of the evaluation latency by upper bound, all results together. */
function buckets(samples) {
  const byBound = new Map();
  for (const { name, labels, value } of samples) {
    if (name !== 'escala_evaluation_latency_seconds_bucket') continue;
    const text = /le="([^"]+)"/.exec(labels)[1];
    const bound = text === '+Inf' ? Infinity : Number(text);
    byBound.set(bound, (byBound.get(bound) ?? 0) + value);
  }
  return byBound;
}
/** The evaluations between two scrapes. Percentiles are estimated inside a bucket, as Prometheus and Grafana do. */
function evaluations(before, after) {
  const [from, to] = [buckets(before), buckets(after)];
  const bounds = [...to.keys()].sort((a, b) => a - b).map((le) => ({ le, count: to.get(le) - (from.get(le) ?? 0) }));
  const all = bounds.at(-1).count;
  const quantile = (q) => {
    if (all === 0) return null;
    const i = bounds.findIndex(({ count }) => count >= q * all);
    if (bounds[i].le === Infinity) return bounds[i - 1].le;
    const lower = i === 0 ? { le: 0, count: 0 } : bounds[i - 1];
    return round(lower.le + ((bounds[i].le - lower.le) * (q * all - lower.count)) / (bounds[i].count - lower.count));
  };
  const delta = (name, label) => total(after, name, label) - total(before, name, label);
  return {
    requested: delta('escala_evaluations_requested_total'),
    completed: delta('escala_evaluations_completed_total'),
    eligible: delta('escala_evaluations_completed_total', 'result="ELIGIBLE"'),
    p50: quantile(0.5),
    p95: quantile(0.95),
    p99: quantile(0.99),
    within5s: all === 0 ? null : bounds.find(({ le }) => le === 5).count / all,
  };
}
const round = (n) => Math.round(n * 1000) / 1000;
/** The database connections of escala-api about every 5 s: the most in use, and the most requests waiting for one. */
function watchPool() {
  const most = { active: 0, waiting: 0 };
  const timer = setInterval(async () => {
    const now = await scrape().catch(() => []);
    most.active = Math.max(most.active, total(now, 'hikaricp_connections_active'));
    most.waiting = Math.max(most.waiting, total(now, 'hikaricp_connections_pending'));
  }, 5000);
  return () => {
    clearInterval(timer);
    return most;
  };
}

// ---- Synthetic data -------------------------------------------------------------------------------------------------
async function api(token, method, url, body) {
  const answer = await fetch(API + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await answer.text();
  if (!answer.ok) throw new Error(`${method} ${url}: ${answer.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const signIn = async (memberId) => (await api(null, 'POST', '/api/v1/auth/mock-sign-in', { memberId })).token;

const LISBON = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon', hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
});
const offset = (instant) => {
  const p = Object.fromEntries(LISBON.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
};
/** An hour of the clock in Lisbon, on a day given as its midnight in UTC. */
const lisbon = (day, hour) => {
  const clock = day + hour * HOUR;
  return clock - offset(clock - offset(clock));
};
const today = () => {
  const now = Date.now();
  return Math.floor((now + offset(now)) / DAY) * DAY;
};
const monday = (day) => day - ((new Date(day).getUTCDay() + 6) % 7) * DAY;
function isoWeek(aMonday) {
  const year = new Date(aMonday + 3 * DAY).getUTCFullYear(); // The year of its Thursday
  const number = 1 + (aMonday - monday(Date.UTC(year, 0, 4))) / (7 * DAY);
  return `${year}-W${String(number).padStart(2, '0')}`;
}

// A full week: three shifts of 8 h a day with five people each, 21 shifts and 105 places
const SHIFTS = [[0, 'NIGHT'], [8, 'DAY'], [16, 'DAY']];
const CREW = [{ role: 'CREW_CHIEF', count: 1 }, { role: 'DRIVER', count: 1 }, { role: 'CREW_MEMBER', count: 3 }];
const ROLES = CREW.flatMap(({ role, count }) => Array(count).fill(role));
const ON_SHIFTS = 7 * SHIFTS.length * ROLES.length;
const DECLARERS = 120;

/** The week that starts on this Monday, with the same member on the same place every week: one shift each. */
function fullWeek(aMonday, rostered) {
  const shifts = [];
  for (let day = 0; day < 7; day++) {
    for (const [hour, period] of SHIFTS) {
      const date = aMonday + day * DAY;
      const crew = rostered.slice(shifts.length * ROLES.length, (shifts.length + 1) * ROLES.length);
      shifts.push({
        key: `shift-${shifts.length}`,
        id: null,
        dutyDate: new Date(date).toISOString().slice(0, 10),
        period,
        startsAt: new Date(lisbon(date, hour)).toISOString(),
        endsAt: new Date(lisbon(date, hour + 8)).toISOString(),
        crew: CREW,
        assigned: crew.map(({ id }, i) => ({ role: ROLES[i], memberId: id })),
        driverLicenceClass: 'C',
      });
    }
  }
  return { week: isoWeek(aMonday), shifts };
}

/** 225 people, by the API: 105 who are on the weeks, and 120 who only say when they can't come. */
async function seedPeople() {
  const users = await api(null, 'GET', '/api/v1/auth/mock-users');
  const token = (name) => signIn(users.find((user) => user.fullName === name).id);
  const [admin, supervisor] = [await token('Synthetic Admin'), await token('Synthetic Supervisor')];
  const people = [];
  const make = async (i) => {
    const { id } = await api(admin, 'POST', '/api/v1/members', {
      fullName: `Load Member ${String(i + 1).padStart(3, '0')}`,
      rank: 'FIREFIGHTER_3RD_CLASS',
      serviceType: 'PROFESSIONAL',
      rosterStatus: 'ACTIVE_ROSTER',
      withinAgeLimit: true,
      contact: null,
      functions: [i < ON_SHIFTS ? ROLES[i % ROLES.length] : 'CREW_MEMBER'],
      licences: [{ licenceClass: 'C', expiresOn: '2035-12-31' }],
      certifications: [],
    });
    people[i] = { id, token: await signIn(id) };
  };
  for (let i = 0; i < ON_SHIFTS + DECLARERS; i += 15) {
    await Promise.all(Array.from({ length: 15 }, (_, j) => make(i + j)));
  }
  return { supervisor, rostered: people.slice(0, ON_SHIFTS), declarers: people.slice(ON_SHIFTS), people };
}

/** The week everyone opens: published before the measurements, and read back. */
async function publishFirst(data, week) {
  const { id } = await api(data.supervisor, 'POST', '/api/v1/schedule-publications', week);
  for (let tries = 0; tries < 120; tries++) {
    const { status, conflicts } = await api(data.supervisor, 'GET', `/api/v1/schedule-publications/${id}`);
    if (status === 'PUBLISHED') break;
    if (status !== 'CHECKING') throw new Error(`${week.week} ${status}: ${JSON.stringify(conflicts).slice(0, 500)}`);
    await sleep(500);
  }
  const shifts = await api(data.supervisor, 'GET', `/api/v1/piquetes?week=${week.week}`);
  const named = shifts.flatMap((shift) => shift.slots).filter((slot) => slot.memberName).length;
  if (shifts.length !== week.shifts.length || named !== ON_SHIFTS) throw new Error(`${week.week}: ${named} people`);
}

// ---- One run --------------------------------------------------------------------------------------------------------
function k6(seed, { scenario, rate, seconds }) {
  // As base64, so nothing in the data can be read as code
  const data = Buffer.from(JSON.stringify(seed)).toString('base64');
  const script = `const SEED_BASE64 = '${data}';\n${readFileSync(path.join(HERE, 'load.k6.js'), 'utf8')}`;
  const settings = { SCENARIO: scenario, RATE: rate, SECONDS: seconds, MAX_PEOPLE: options['max-people'] };
  return new Promise((done, failed) => {
    const child = spawn('docker', [
      'run', '--rm', '-i', '--name', `${PROJECT}-k6`, '--network', `${PROJECT}_default`,
      ...Object.entries(settings).flatMap(([name, value]) => ['-e', `${name}=${value}`]),
      K6, 'run', '--quiet', '--no-usage-report', '-',
    ]);
    let out = '';
    let errors = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (errors += chunk));
    child.on('error', failed);
    child.on('close', (code) =>
      code === 0 ? done({ metrics: JSON.parse(out), errors }) : failed(new Error(`k6 ${code}: ${errors.slice(-2000)}`)),
    );
    child.stdin.end(script);
  });
}
const trend = (metric) =>
  metric && { count: metric.values.count, p50: round(metric.values.med), p95: round(metric.values['p(95)']), p99: round(metric.values['p(99)']), max: round(metric.values.max) };
const counted = (metric) => metric?.values.count ?? 0;

async function measure(data, setup) {
  const hostBefore = await quiet();
  const before = await scrape();
  const containers = watchContainers();
  const pool = watchPool();
  const cpu = cpuTimes();
  const startedAt = new Date().toISOString();
  const { metrics, errors } = await k6(data, setup);
  const connections = pool();
  const hostDuring = cpuSince(cpu);
  const { usage, beside } = await containers();
  // The evaluations asked for under load are waited for, however long they take, and counted
  let after = await scrape();
  for (let tries = 0; tries < 180; tries++) {
    const { requested, completed } = evaluations(before, after);
    if (requested === completed) break;
    await sleep(1000);
    after = await scrape();
  }
  // Building a Docker image or a project is in no container of the list: it shows as work that nothing here explains
  const ours = Object.values(usage).reduce((sum, { cpuMean }) => sum + cpuMean, 0) / os.cpus().length;
  if (hostDuring - ours > BUSY_ELSEWHERE) beside.push(`something that used ${Math.round(hostDuring - ours)}% of the computer`);
  const hostAfter = await cpuNow();
  if (hostAfter >= BUSY) beside.push(`something that used ${hostAfter}% of the computer after the run`);
  if (beside.length) return { beside };
  const requests = counted(metrics.load_requests);
  const servedIn = metrics.answered_at.values.max / 1000; // Longer than the run when a queue was left at its end
  return {
    ...setup,
    startedAt,
    arrived: counted(metrics.iterations) - (setup.scenario === 'publish' ? 1 : 0),
    notStarted: counted(metrics.dropped_iterations), // More than MAX_PEOPLE were already waiting
    mostAtOnce: metrics.vus?.values.max,
    requests,
    failures: counted(metrics.load_failures),
    failedAs: Object.fromEntries(
      Object.entries(metrics)
        .filter(([name, metric]) => /^failed_\d+$/.test(name) && counted(metric) > 0)
        .map(([name, metric]) => [name.slice(7), counted(metric)]),
    ),
    servedInSeconds: round(servedIn),
    requestsPerSecond: round(requests / servedIn),
    week: trend(metrics.week_ms),
    weekFailures: counted(metrics.week_failures),
    open: trend(metrics.open_ms),
    declare: trend(metrics.declare_ms),
    declareFailures: counted(metrics.declare_failures),
    ...(setup.scenario === 'publish' && {
      weeksPublished: counted(metrics.weeks_published),
      weeksNotPublished: counted(metrics.weeks_not_published),
      publish: trend(metrics.publish_ms),
      evaluations: evaluations(before, after),
    }),
    connections,
    cpu: { computerBefore: hostBefore, computerDuring: hostDuring, computerAfter: hostAfter, containers: usage },
    ...(errors.trim() && { errors: errors.trim().split('\n').slice(0, 5) }),
  };
}

// ---- What it ran on -------------------------------------------------------------------------------------------------
async function environment() {
  const info = JSON.parse(docker(['info', '--format', '{{json .}}']));
  const git = (...args) => spawnSync('git', args, { cwd: REPO, encoding: 'utf8' }).stdout.trim();
  const limits = {};
  for (const name of lines(compose(['ps', '--format', '{{.Name}}']))) {
    const [memory, cpus] = docker(['inspect', '-f', '{{.HostConfig.Memory}} {{.HostConfig.NanoCpus}}', name]).split(' ').map(Number);
    limits[short(name)] = { memory: memory || 'none', cpus: cpus || 'none' };
  }
  const now = await scrape();
  return {
    commit: git('rev-parse', '--short=8', 'HEAD'),
    changedApps: git('status', '--porcelain', '--', 'apps', 'compose.yaml', 'infra', 'contracts') || 'none',
    computer: { processor: os.cpus()[0].model.trim(), threads: os.cpus().length, memoryGiB: round(os.totalmem() / 2 ** 30), system: `${os.version()} ${os.release()}` },
    docker: { version: info.ServerVersion, cpus: info.NCPU, memoryGiB: round(info.MemTotal / 2 ** 30) },
    k6: docker(['image', 'inspect', '-f', '{{index .RepoDigests 0}}', K6]),
    limits,
    apiHeapMaxMiB: Math.round(total(now.filter((s) => s.value > 0), 'jvm_memory_max_bytes', 'area="heap"') / 2 ** 20),
    connectionsMax: total(now, 'hikaricp_connections_max'),
    otherContainers: others(),
  };
}

// ---- Tables ---------------------------------------------------------------------------------------------------------
const ms = (value) => (value === undefined || value === null ? '–' : String(Math.round(value)));
const percent = (part, whole) => (whole ? `${((100 * part) / whole).toFixed(2)}%` : '–');
function table(runs) {
  const rows = [
    '| Scenario | People/s | Round | Measured | Count | Per second | p50 ms | p95 ms | p99 ms | Errors | Not started |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  const row = (run, what, t, failures, count = t.count) =>
    rows.push(`| ${run.scenario} | ${run.rate} | ${run.round} | ${what} | ${count} | ${(count / run.servedInSeconds).toFixed(1)} | ${ms(t.p50)} | ${ms(t.p95)} | ${ms(t.p99)} | ${failures} | ${run.notStarted} |`);
  const order = (run) => SCENARIOS.indexOf(run.scenario) * 1e6 + run.rate * 10 + run.round;
  for (const run of [...runs].sort((a, b) => order(a) - order(b))) {
    if (run.week) row(run, 'open the week', run.week, percent(run.weekFailures, run.week.count));
    if (run.declare) row(run, 'say "I can\'t"', run.declare, percent(run.declareFailures, run.declare.count));
    if (run.evaluations) {
      const { p50, p95, p99, requested, completed } = run.evaluations;
      row(run, 'eligibility check', { p50: p50 * 1000, p95: p95 * 1000, p99: p99 * 1000 }, percent(requested - completed, requested), completed);
    }
  }
  return rows.join('\n');
}

// ---- The test -------------------------------------------------------------------------------------------------------
let stopping = false;
process.on('SIGINT', () => {
  if (stopping) return;
  stopping = true;
  say('stopping: removing the stack and its data');
  spawnSync('docker', ['rm', '-f', `${PROJECT}-k6`]);
  clean();
  process.exit(130);
});

let ranOn;
let runs = [];
if (options.continue && existsSync(options.out)) {
  ({ ranOn, runs } = JSON.parse(readFileSync(options.out, 'utf8')));
  const whole = (turn) => runs.filter(({ round }) => round === turn).length === SCENARIOS.length * LEVELS.length;
  runs = runs.filter(({ round }) => whole(round));
}
const save = () => {
  mkdirSync(path.dirname(options.out), { recursive: true });
  writeFileSync(options.out, `${JSON.stringify({ ranOn, runs }, null, 1)}\n`);
};
try {
  if (!docker(['images', '-q', K6])) docker(['pull', '--quiet', K6]);
  for (let turn = 1; turn <= ROUNDS; turn++) {
    if (runs.some(({ round }) => round === turn)) continue;
    say(`round ${turn} of ${ROUNDS}: a new stack with an empty database`);
    await quiet();
    clean();
    start();
    const data = await seedPeople();
    ranOn ??= await environment();
    // From the week after next, so no shift is close enough to ask for a presence confirmation
    let next = monday(today()) + 14 * DAY;
    const takeWeek = () => fullWeek((next += 7 * DAY) - 7 * DAY, data.rostered);
    const first = takeWeek();
    await publishFirst(data, first);
    const seed = (weeks) => ({
      week: first.week, from: today() + 14 * DAY, supervisor: data.supervisor, weeks,
      people: data.people.map(({ token }) => ({ token })), declarers: data.declarers.map(({ token }) => ({ token })),
    });
    const weeksFor = (scenario, seconds) => (scenario === 'publish' ? Array.from({ length: Math.ceil((seconds - 10) / 10) }, takeWeek) : []);
    say('warm-up, not measured');
    const warm = { scenario: 'publish', rate: LEVELS[Math.floor((LEVELS.length - 1) / 2)], seconds: 40 };
    await k6(seed(weeksFor(warm.scenario, warm.seconds)), warm);
    for (const scenario of SCENARIOS) {
      for (const rate of LEVELS) {
        for (;;) {
          const run = { round: turn, ...(await measure(seed(weeksFor(scenario, SECONDS)), { scenario, rate, seconds: SECONDS })) };
          if (run.beside) {
            say(`${scenario} ${rate}/s: thrown away and repeated, ${run.beside.join(', ')} was running`);
            continue;
          }
          runs.push(run);
          save();
          const { evaluations: checks } = run;
          say(`${scenario} ${rate}/s: ${run.requests} requests, ${run.failures} errors, ${run.notStarted} not started; p95 week ${ms(run.week?.p95)} ms, can't ${ms(run.declare?.p95)} ms${checks ? `, check ${checks.p95} s (${checks.completed}/${checks.requested}, ${run.weeksPublished} weeks)` : ''}; computer ${run.cpu.computerDuring}%`);
          break;
        }
      }
    }
  }
} finally {
  if (!stopping) clean();
}
console.log(`\n${table(runs)}\n\nEverything measured is in ${options.out}. The stack and its data were removed.`);
