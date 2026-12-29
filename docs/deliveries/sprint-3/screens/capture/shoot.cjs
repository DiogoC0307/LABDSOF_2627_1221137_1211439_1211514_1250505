/**
 * Takes the pictures of ../README.md, at 2x, into raw/: the real web app, with the made-up week of data.cjs as the API's
 * answers. It says "no problems", or what went wrong: an error of the page, an answer with an error, or a request that
 * nothing here answers. How to run it is in ../README.md.
 *
 *   node shoot.cjs              all of them
 *   node shoot.cjs 12 before-   only those whose name starts like this
 */
const { chromium, expect } = require('../../../../../e2e/node_modules/@playwright/test');
const data = require('./data.cjs');
const OUT = `${__dirname}/raw/`;
const APP = { new: 'http://localhost:8100', old: 'http://localhost:8101' }; // compose.yaml
const PEOPLE = {
  member: { token: 'made-up', memberId: data.id(data.ME), role: 'MEMBER', fullName: data.ME },
  supervisor: { token: 'made-up', memberId: 'm-teresa-vilar', role: 'SUPERVISOR', fullName: 'Teresa Vilar' },
  admin: { token: 'made-up', memberId: 'm-luis-prata', role: 'ADMIN', fullName: 'Luís Prata' },
};
const at = (d, from, to) => ({ startsAt: `${d}T${from}:00Z`, endsAt: `${to.length > 5 ? to : `${d}T${to}`}:00Z` });
const SWAP = {
  id: 'swap-1', status: 'PENDING', week: '2027-W01',
  requesterId: data.id('Filipe Simões'), requesterName: 'Filipe Simões', requesterRole: 'CREW_MEMBER', requesterSlotId: 'sat-d-2',
  requesterStartsAt: '2027-01-09T08:00:00Z', requesterEndsAt: '2027-01-09T20:00:00Z',
  colleagueId: data.id(data.ME), colleagueName: data.ME, colleagueRole: 'CREW_MEMBER', colleagueSlotId: 'fri-d-2',
  colleagueStartsAt: '2027-01-08T08:00:00Z', colleagueEndsAt: '2027-01-08T20:00:00Z',
};
const NOTIFICATIONS = [
  { id: 'cover', type: 'COVER_REQUESTED', week: '2027-W02', coverRequestId: 'cover-1', role: 'CREW_MEMBER', ...at('2027-01-13', '08:00', '20:00'), createdAt: '2027-01-05T09:20:00Z', read: false },
  { id: 'presence', type: 'SHIFT_CONFIRMATION_REQUESTED', week: '2027-W01', slotId: 'fri-d-2', ...at('2027-01-08', '08:00', '20:00'), createdAt: '2027-01-05T08:00:00Z', read: false },
  { id: 'swap', type: 'SWAP_REQUESTED', week: '2027-W01', swapRequestId: 'swap-1', role: 'CREW_MEMBER', counterpartRole: 'CREW_MEMBER', ...at('2027-01-09', '08:00', '20:00'), previousStartsAt: '2027-01-08T08:00:00Z', previousEndsAt: '2027-01-08T20:00:00Z', createdAt: '2027-01-04T21:10:00Z', read: true },
  { id: 'extra', type: 'EXTRA_HOURS_APPROVED', week: '2026-W53', extraHoursId: 'x2', ...at('2027-01-02', '14:30', '18:15'), createdAt: '2027-01-04T10:00:00Z', read: true },
  { id: 'published', type: 'WEEKLY_SCHEDULE_PUBLISHED', week: '2027-W01', shiftCount: 3, createdAt: '2027-01-02T17:00:00Z', read: true },
];
const extra = (id, kind, status, times, reason, more = {}) => ({ id, kind, status, shiftStartsAt: null, ...times, reason, rejectionReason: null, contestComment: null, finalRejectionReason: null, decidedAt: null, ...more });
const EXTRA = [
  extra('x1', 'CALL_OUT', 'WAITING', at('2027-01-03', '21:10', '2027-01-04T00:40'), 'Called in for a chimney fire.'),
  extra('x2', 'CALL_OUT', 'APPROVED', at('2027-01-02', '14:30', '18:15'), 'Called in for a road accident.', { decidedAt: '2027-01-04T10:00:00Z' }),
  extra('x3', 'EXTENSION', 'REJECTED', at('2026-12-30', '20:00', '20:20'), 'Cleaning the vehicle after the shift.', { shiftStartsAt: '2026-12-30T08:00:00Z', rejectionReason: 'Under 30 minutes, it is part of the shift.', decidedAt: '2026-12-31T09:00:00Z' }),
];
const READ = { id: 'msg-1', referenceDate: '2027-01-05', method: 'MODEL', status: 'PROPOSED', periods: [
  { startDate: '2027-01-16', startTime: '18:00', endDate: '2027-01-16', endTime: '08:00', weekdays: [] },
  { startDate: '2027-01-20', endDate: '2027-01-22', weekdays: [] },
] };
const SAVED = [{ id: 'u1', startsAt: '2027-01-28T00:00:00Z', endsAt: '2027-01-29T00:00:00Z', source: 'FORM' }];

// All that the API of v0.4.0 sent: its notifications, and no names on a shift
const OLD_TYPES = ['WEEKLY_SCHEDULE_PUBLISHED', 'ADDED_TO_SHIFT', 'REMOVED_FROM_SHIFT', 'SHIFT_TIMES_CHANGED', 'SHIFT_CANCELLED', 'SLOT_OPENED', 'COVER_REQUESTED', 'COVER_ESCALATED', 'COVER_FILLED'];
const OLD_PIQUETES = data.piquetes.map((p) => ({ ...p, slots: p.slots.map(({ id, role, status, memberId }) => ({ id, role, status, memberId })) }));
function answer(version, who, options, method, path, search) {
  const week = search.get('week');
  if (path === 'auth/mock-users') return Object.values(PEOPLE).map((p) => ({ id: p.memberId, fullName: p.fullName, role: p.role }));
  if (path === 'auth/mock-sign-in') return PEOPLE[who];
  if (path === 'piquetes') return !week || week === '2027-W01' ? (version === 'old' ? OLD_PIQUETES : data.piquetes) : [];
  if (path === 'members') return data.members;
  if (/^members\/[^/]+\/cover-balance$/.test(path)) return { given: 3, received: 1, hidden: false, since: '2026-01-05T10:00:00Z' };
  if (/^members\/[^/]+$/.test(path)) return { id: PEOPLE[who].memberId, fullName: PEOPLE[who].fullName, serviceType: 'PROFESSIONAL', functions: ['CREW_MEMBER'] };
  if (/^schedule-drafts\//.test(path)) return method === 'GET' ? 404 : method === 'PUT' ? { week: '2027-W01', shifts: [], updatedAt: '2027-01-05T10:00:00Z' } : 204;
  if (path === 'risk/today') return { dico: '1312', rcm: 2, fetchedAt: '2027-01-05T07:00:00Z', dataAgeHours: 3, source: 'IPMA', assumedHigher: false };
  if (path === 'notifications') return who !== 'member' ? [] : version === 'old' ? NOTIFICATIONS.filter((n) => OLD_TYPES.includes(n.type)) : NOTIFICATIONS;
  if (/^notifications\/(.+\/)?read$/.test(path)) return 204;
  if (path === 'candidate-checks') return { id: 'check', status: 'DONE', candidates: data.check.map(({ memberId, result, rules }) => ({ memberId, result, rules })) };
  if (path === 'swaps/swap-1') return SWAP;
  if (path === 'cover-requests/cover-1/accept') return {};
  if (path === 'extra-hours') return EXTRA;
  if (path === 'unavailabilities') return options.saved ?? SAVED;
  if (path === 'unavailability-messages/settings') return { aiEnabled: !!options.ai };
  if (path === 'unavailability-messages') return { ...READ, status: 'PENDING', periods: [] };
  if (path === 'unavailability-messages/msg-1') return READ;
  if (path === 'corps-settings') return { approvalRequired: false, approvingRank: null, overloadMultiple: 2, overloadMinimum: 3, certificationWarningDays: 30, updatedBy: 'Luís Prata', updatedAt: '2027-01-02T11:20:00Z' };
  if (path === 'hour-limits') return { weeklyHours: { professional: 40, volunteer: 24 }, extraHours: { professional: 10, volunteer: 8 }, changedBy: 'Luís Prata', changedAt: '2027-01-02T11:20:00Z' };
  return undefined;
}

const PHONE = { width: 360, height: 912 };
const COMPUTER = { width: 1280, height: 800 };
const name = (page, text) => page.getByRole('button', { name: text, exact: true });
const shift = (page, key) => page.locator(`[data-shift-id="${key}"]`).last();
const bell = (page) => page.getByRole('button', { name: /^Notifications/ }).first();

/** name: [version, who, size, options, what to do before the picture] */
const SHOTS = {
  '01-my-shifts': ['new', 'member', { width: 360, height: 880 }, {}, async () => {}],
  '02-shift-to-answer': ['new', 'member', PHONE, {}, async (page) => { await shift(page, 'fri-d').click(); await expect(name(page, "I'm coming").last()).toBeVisible(); }],
  '03-notifications': ['new', 'member', PHONE, {}, async (page) => { await bell(page).click(); await expect(page.getByText('Can you cover a shift?')).toBeVisible(); }],
  '04-cover-accepted': ['new', 'member', PHONE, {}, async (page) => { await bell(page).click(); await name(page, 'Yes, I can').click(); await expect(page.getByText('You are covering this shift.')).toBeVisible(); }],
  '05-swap': ['new', 'member', PHONE, {}, async (page) => { await bell(page).click(); await page.getByRole('listitem').filter({ hasText: 'Swap with Filipe Simões?' }).getByRole('button').first().click(); await expect(page.locator('mat-dialog-container').getByRole('button', { name: 'Accept' })).toBeVisible(); }],
  '06-when-i-cant-ai': ['new', 'member', PHONE, { ai: true }, async (page) => {
    await page.goto(page.base + '/unavailability');
    await page.getByLabel("When can't you serve?").fill("Not on the 16th from 6 pm to 8 am, nor from the 20th to the 22nd.");
    await name(page, 'Send').click();
    await expect(name(page, 'Yes, save it')).toBeVisible();
  }],
  '07-when-i-cant-form': ['new', 'member', PHONE, {}, async (page) => {
    await page.goto(page.base + '/unavailability');
    await page.getByLabel('First day').fill('2027-01-16');
    await page.getByLabel('Last day').fill('2027-01-17');
  }],
  '08-extra-hours': ['new', 'member', PHONE, {}, async (page) => { await page.goto(page.base + '/extra-hours'); await expect(page.getByText('Called in for a chimney fire.')).toBeVisible(); }],
  '09-week': ['new', 'supervisor', COMPUTER, {}, async () => {}],
  '10-add-someone': ['new', 'supervisor', COMPUTER, {}, async (page) => {
    await name(page, 'Edit schedule').click();
    await shift(page, 'fri-d').click();
    await page.locator('app-shift-panel').getByRole('button', { name: /^Driver Nobody yet/ }).click();
    await expect(page.getByText('Shift too long for a volunteer.')).toHaveCount(1);
    await page.getByText('Add a driver', { exact: true }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  }],
  '11-publish': ['new', 'supervisor', COMPUTER, {}, async (page) => {
    await name(page, 'Edit schedule').click();
    await shift(page, 'fri-d').click();
    await page.locator('app-shift-panel').getByRole('button', { name: /^Driver Nobody yet/ }).click();
    await page.getByRole('button', { name: /^Assign Rui Barros/ }).click();
    await page.locator('app-shift-panel').getByRole('button', { name: /^Close/ }).click();
    await expect(page.locator('app-shift-panel')).toHaveCount(0);
    await page.locator('.btn-publish').click();
    await expect(page.getByRole('dialog', { name: /^Publish/ })).toBeVisible();
  }],
  '12-settings': ['new', 'admin', { width: 1280, height: 1240 }, {}, async (page) => { await page.goto(page.base + '/settings'); await expect(page.locator('#weekly-volunteer')).toBeVisible(); }],
  'before-my-shifts': ['old', 'member', { width: 360, height: 880 }, {}, async () => {}],
  'before-when-i-cant': ['old', 'member', PHONE, {}, async (page) => { await page.goto(page.base + '/unavailability'); await page.locator('[name="startDate"]').fill('2027-01-16'); await page.locator('[name="endDate"]').fill('2027-01-17'); }],
  'before-week': ['old', 'supervisor', COMPUTER, {}, async () => {}],
  'before-shift': ['old', 'member', PHONE, {}, async (page) => { await shift(page, 'fri-d').click(); }],
};

(async () => {
  const only = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--lang=en-GB'], env: { ...process.env, LANGUAGE: 'en-GB' } });
  const problems = [];
  await Promise.all(Object.entries(SHOTS).filter(([key]) => !only.length || only.some((each) => key.startsWith(each))).map(async ([key, [version, who, size, options, act]]) => {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 2, locale: 'en-GB', timezoneId: 'Europe/Lisbon', serviceWorkers: 'block', reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.base = APP[version];
    await page.clock.setFixedTime(data.NOW);
    page.on('pageerror', (error) => problems.push(`${key}: ${error.message}`));
    page.on('response', (r) => r.status() >= 400 && !/schedule-drafts/.test(r.url()) && problems.push(`${key}: ${r.status()} ${r.url()}`));
    await page.route('**/api/v1/**', (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname.replace('/api/v1/', '');
      const got = answer(version, who, options, route.request().method(), path, url.searchParams);
      if (got === undefined) { problems.push(`${key}: not answered: ${route.request().method()} ${path}`); return route.abort(); }
      return typeof got === 'number' ? route.fulfill({ status: got }) : route.fulfill({ json: got });
    });
    try {
      await page.goto(page.base + '/');
      await page.getByRole('button', { name: new RegExp('^' + PEOPLE[who].fullName) }).click();
      await expect(page.locator('.week-status')).not.toBeEmpty();
      if (who !== 'admin') await expect(page.locator('[data-shift-id], .shift-card, .shift-block').first()).toBeVisible();
      await act(page);
      await page.evaluate(() => document.activeElement?.blur());
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}${key}.png` });
    } catch (error) {
      problems.push(`${key}: ${error.message.split('\n').slice(0, 4).join(' ')}`);
      await page.screenshot({ path: `${OUT}${key}-FAILED.png` });
    }
    await context.close();
  }));
  await browser.close();
  console.log(problems.length ? problems.join('\n') : 'no problems');
  process.exitCode = problems.length ? 1 : 0;
})();
