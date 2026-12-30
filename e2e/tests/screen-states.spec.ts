import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { animationsDone, axeAtBothWidths } from './axe';
import { cut, small, widestLetters } from './layout-checks';
import { PEOPLE, signInAsAdmin } from './made-up-admin';
import { bell, openWithNotifications } from './made-up-notifications';
import { WEEK as MADE_UP, openWeek } from './made-up-week';
import { appKeptOffline } from './service-worker';
import { account, signIn } from './sign-in';

/**
 * What each screen says while its data loads, when the server fails and when there is no network, and "Try again"
 * (SCRUM-182): Escala never says something that it does not know yet. What the pages ask is held and answered here, in
 * the order of each test, so nothing depends on how fast the stack is, and nothing is saved.
 */
const WIDTHS = [320, 360, 768, 1024, 1280];
const NOT_ANSWERING = 'Escala is not answering. Try again in a moment.';
const NO_NETWORK = 'There is no network. Check it, then try again.';

type Address = string | RegExp | ((url: URL) => boolean);

/** Holds what the page reads from an address until the test says how it ends. */
async function hold(page: Page, address: Address) {
  const held: Route[] = [];
  await page.route(address, (route) => (route.request().method() === 'GET' ? void held.push(route) : route.fallback()));
  const end = async (how: (route: Route) => Promise<void>) => {
    await expect.poll(() => held.length, { message: 'the page asks' }).toBeGreaterThan(0);
    await Promise.all(held.splice(0).map(how));
  };
  return {
    fails: () => end((route) => route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>503</h1>' })),
    noNetwork: () => end((route) => route.abort('internetdisconnected')),
    answers: () => end((route) => route.fallback()),
  };
}

/** Nothing cut, no sideways scroll and nothing to touch under 44 px, at the five widths. */
async function fits(page: Page, state: string, root: string): Promise<void> {
  const found: string[] = [];
  const before = page.viewportSize()!;
  const { height } = before;
  await animationsDone(page);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height });
    const wider = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const inError = `${root} app-load-error`;
    const parts = [...(await cut(page, '', inError)), ...(await small(page, inError))];
    found.push(...parts.map((part) => `${state}, ${width} px: ${part}`), ...(wider > 0 ? [`${state}, ${width} px: +${wider}`] : []));
  }
  await page.setViewportSize(before);
  expect(found).toEqual([]);
}

interface Screen {
  what: string; // "Could not load the week's schedule."
  loading?: string;
  root?: string;
  then: Locator; // On the page once it is here
  never?: RegExp; // What nobody may read before that
}

/** Loading, the server fails, no network, and then it is here, each time with "Try again". */
async function goesThrough(page: Page, address: Awaited<ReturnType<typeof hold>>, screen: Screen): Promise<void> {
  const { what, loading = 'Loading…', root = 'main', then, never = /$^/ } = screen;
  const part = page.locator(root);
  const alert = part.getByRole('alert');
  const again = part.getByRole('button', { name: 'Try again' });

  await expect(part.getByText(loading, { exact: true }).first()).toBeVisible();
  await expect(alert).toHaveCount(0);
  await expect(part).not.toContainText(never, { useInnerText: true });

  await address.fails();
  await expect(alert).toHaveText(`${what} ${NOT_ANSWERING}`);
  await expect(part.getByText(loading, { exact: true })).toHaveCount(0);
  await expect(part).not.toContainText(never, { useInnerText: true });
  await fits(page, what, root);
  expect(await axeAtBothWidths(page, what)).toEqual([]);

  await again.click();
  await expect(alert).toHaveCount(0);
  await expect(part.getByText(loading, { exact: true }).first()).toBeVisible();
  await expect(page.locator(':focus')).toHaveCount(1); // Not lost with the button
  await address.noNetwork();
  await expect(alert).toHaveText(`${what} ${NO_NETWORK}`);
  await fits(page, what, root);

  await again.click();
  await address.answers();
  await expect(then).toBeVisible();
  await expect(alert).toHaveCount(0);
}

const OWN = (url: URL) => /^\/api\/v1\/members\/[^/]+$/.test(url.pathname);
const WEEK = '**/api/v1/piquetes?week=*';

test.describe('What each screen says while it loads and when it does not (SCRUM-182)', () => {
  test.use({ actionTimeout: 15_000, viewport: { width: 360, height: 740 } });

  test('TC-SCRUM-182-18 signing in', async ({ page }) => {
    const people = await hold(page, '**/api/v1/auth/mock-users');
    await page.goto('/');
    const then = page.getByRole('button', { name: 'Synthetic Member' });
    await goesThrough(page, people, { what: 'Could not load the people.', then });
  });

  for (const who of ['Synthetic Member', 'Synthetic Supervisor'] as const) {
    test(`TC-SCRUM-182-18 the Schedule, ${who}, with no week kept`, async ({ page }) => {
      await openWeek(page, who);
      const week = await hold(page, WEEK);
      await page.evaluate(() => localStorage.removeItem('escala.lastPiquetes'));
      await page.reload();
      await goesThrough(page, week, {
        what: "Could not load the week's schedule.",
        then: page.locator('.shift-card').first(),
        never: /no shifts/i,
      });
    });
  }

  test('TC-SCRUM-182-39 on a computer, a member with no shifts in the week reads it, and only once the week is here', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const withoutMe = MADE_UP.map((shift) => ({ ...shift, places: shift.places.filter(({ name }) => name !== 'me') }));
    await openWeek(page, 'Synthetic Member', { week: withoutMe });
    const week = await hold(page, WEEK);
    await page.evaluate(() => localStorage.removeItem('escala.lastPiquetes'));
    await page.reload();
    const none = page.getByText('You have no shifts this week.');
    const days = page.locator('.day-column');
    await goesThrough(page, week, { what: "Could not load the week's schedule.", then: none, never: /no shifts/i });
    await expect(days).toHaveCount(0); // Not over an empty grid
    expect(await axeAtBothWidths(page, 'no shifts')).toEqual([]);

    await page.getByRole('button', { name: 'See the weekly schedule' }).focus();
    await page.keyboard.press('Enter');
    await expect(days).toHaveCount(7);
    await expect(page.locator('.week-grid')).toBeFocused();
    await expect(none).toBeHidden();
  });

  test('TC-SCRUM-221-07, 08 on a computer, a week with nothing published says so, and "My covers" is right under it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openWeek(page, 'Synthetic Member', { week: [] });
    const grid = page.locator('.day-column');
    const covers = page.locator('.cover-balance');
    const under = async (above: Locator) => {
      await expect(above).toBeVisible();
      const [top, bottom] = [(await covers.boundingBox())!.y, await above.evaluate((each) => each.getBoundingClientRect().bottom)];
      return Math.round(top - bottom);
    };
    expect(await under(page.locator('.none-mine')), 'no shifts of the member').toBeLessThanOrEqual(32);

    await page.getByRole('button', { name: 'Weekly Schedule', exact: true }).click();
    await expect(page.locator('.empty-week')).toHaveText('No shifts are published for this week yet.');
    await expect(grid).toHaveCount(0);
    expect(await axeAtBothWidths(page, 'nothing published')).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'My Shifts' }).click();

    // While another week loads the grid is there, as before; when it does not come, only what went wrong
    const week = await hold(page, WEEK);
    await page.getByRole('button', { name: 'Next week', exact: true }).click();
    await expect(grid).toHaveCount(7);
    await week.fails();
    await expect(grid).toHaveCount(0);
    expect(await under(page.locator('app-load-error')), 'not loaded').toBeLessThanOrEqual(32);
  });

  test('TC-SCRUM-221-05 "There is no network" goes away when it is back, and the answer is not sent by itself', async ({ page, context }) => {
    await openWeek(page, 'Synthetic Member');
    let tries = 0;
    await page.route('**/api/v1/slots/*/presence', (route) => (++tries, route.abort('internetdisconnected')));
    const coming = page.getByRole('button', { name: /^I'm coming/ });
    const alert = page.getByRole('alert');
    await context.setOffline(true);
    await coming.click();
    await expect(alert).toHaveText('Could not send your answer. There is no network. Check it, then try again.');
    await context.setOffline(false);
    await expect(alert).toHaveCount(0);
    await expect(coming).toBeVisible();
    expect(tries).toBe(1);
  });

  test('TC-SCRUM-182-18 the Schedule, with the week kept on the device', async ({ page }) => {
    await openWeek(page, 'Synthetic Member');
    const week = await hold(page, WEEK);
    await page.reload();
    const note = page.locator('p.notice');
    const again = page.getByRole('button', { name: 'Try again' });
    await week.fails();
    await expect(note).toHaveText('Escala is not answering. Showing the last loaded roster, last updated at 10:00.');
    await expect(page.locator('.shift-card').first()).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 740 });
      expect((await again.boundingBox())!.height, `${width} px`).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    }
    expect(await axeAtBothWidths(page, 'the week kept')).toEqual([]);
    await again.click();
    await expect(page.locator('output.notice').getByText('Loading…')).toBeVisible();
    await week.noNetwork();
    await expect(note).toHaveText('You are offline. Showing the last loaded roster, last updated at 10:00.');
    await again.click();
    await week.answers();
    await expect(note).toHaveCount(0);
    await expect(page.locator('.shift-card').first()).toBeVisible();
  });

  test('TC-SCRUM-182-27 "Try again" brings the draft of the supervisor too, and never over what they changed meanwhile', async ({ page }) => {
    await openWeek(page, 'Synthetic Supervisor');
    // The draft on the server is the one that the app saves here
    let draft: object | null = null;
    const writes: string[] = [];
    await page.route('**/api/v1/schedule-drafts/*', async (route) => {
      const request = route.request();
      if (request.method() === 'GET') {
        await (draft ? route.fulfill({ json: { ...draft, updatedAt: '2026-12-24T09:00:00Z' } }) : route.fallback());
        return;
      }
      writes.push(request.method());
      draft = request.method() === 'PUT' ? (request.postDataJSON() as object) : null;
      await route.fallback();
    });
    const status = page.locator('output.week-status');
    const saturday = page.locator('[data-shift-id="sat"]').first();
    const again = page.getByRole('button', { name: 'Try again' });
    const details = page.getByRole('region', { name: 'Shift details' });
    const assign = async (name: string) => {
      await page.getByRole('button', { name: 'Edit schedule' }).click();
      await saturday.click();
      await details.getByRole('button', { name: /^Driver Nobody yet/ }).click();
      await details.getByRole('button', { name: `Assign ${name} as Driver` }).click();
      await page.getByRole('button', { name: 'Close shift details' }).click();
    };
    await assign('Tiago Vaz');
    await expect(status).toHaveText('1 change not published');
    await expect.poll(() => writes).toEqual(['PUT']);
    // How high the status is on the smallest phone, with the widest letters, until the page is loaded again
    const { width: phone, height } = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height });
    await widestLetters(page);
    const asHigh = (await status.boundingBox())!.height;
    await page.setViewportSize({ width: phone, height });

    const week = await hold(page, WEEK);
    const openOffline = async () => {
      await page.reload();
      await week.noNetwork();
      await expect(status).toHaveText('Published · draft not checked');
    };
    // Nothing changed on the device: the draft comes with the week
    await openOffline();
    await again.click();
    await week.answers();
    await expect(status).toHaveText('1 change not published');
    await expect(again).toHaveCount(0);
    await expect(saturday.locator('app-person-circle[data-initials="TV"]')).toBeVisible();

    // Something changed with no network: it stays, and so does the draft on the server
    await openOffline();
    await assign('Inês Moreira');
    await expect(status).toHaveText('1 change · draft not checked');
    await again.click();
    await week.answers();
    await expect(again).toHaveCount(0);
    await expect(status).toHaveText('1 change · draft not checked');
    await expect(saturday.locator('app-person-circle[data-initials="IM"]')).toBeVisible();
    await expect(saturday.locator('app-person-circle[data-initials="TV"]')).toHaveCount(0);
    expect(writes).toEqual(['PUT']);
    expect(await axeAtBothWidths(page, 'changes, and a draft not checked')).toEqual([]);

    // The status fits beside its buttons, and is not higher than "1 change not published"
    await widestLetters(page);
    await page.setViewportSize({ width: 320, height });
    expect((await status.boundingBox())!.height).toBeLessThanOrEqual(asHigh);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height });
      expect(await cut(page, '', ':is(.publish-bar, div:has(> .week-status))'), `${width} px`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${width} px`).toBeLessThanOrEqual(0);
    }

    // Without what they changed, nothing is in its place any more
    await page.setViewportSize({ width: phone, height });
    await page.getByRole('button', { name: 'Discard' }).click();
    await week.answers();
    await expect(status).toHaveText('1 change not published');
    await expect(saturday.locator('app-person-circle[data-initials="TV"]')).toBeVisible();
    expect(writes).toEqual(['PUT']);
  });

  test('TC-SCRUM-182-18 Extra hours: who they are, and then their list', async ({ page }) => {
    await openWeek(page, 'Synthetic Member', { professional: true });
    await page.route('**/api/v1/extra-hours', (route) => route.fulfill({ json: [] }));
    const own = await hold(page, OWN);
    await page.goto('/extra-hours');
    await goesThrough(page, own, {
      what: 'Could not check if you register extra hours.',
      then: page.getByText('Nothing registered yet.'),
      never: /Only professionals/,
    });
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Extra hours' })).toBeVisible();

    const mine = await hold(page, '**/api/v1/extra-hours');
    await page.reload();
    await own.answers();
    const then = page.getByText('Nothing registered yet.');
    await goesThrough(page, mine, { what: 'Could not load your extra hours.', then, never: /Nothing registered/ });
  });

  test('TC-SCRUM-182-18 Extra hours to decide', async ({ page }) => {
    await openWeek(page, 'Synthetic Supervisor');
    await page.route('**/api/v1/extra-hours/reviews', (route) => route.fulfill({ json: { toDecide: [], decided: [] } }));
    const reviews = await hold(page, '**/api/v1/extra-hours/reviews');
    await page.goto('/extra-hours');
    await goesThrough(page, reviews, {
      what: 'Could not load the extra hours to decide.',
      then: page.getByText('Nothing waiting for you.'),
      never: /Nothing waiting/,
    });
  });

  test("TC-SCRUM-182-18 When I can't: the dates, and what was written stays", async ({ page }) => {
    await page.route('**/api/v1/unavailability-messages/settings', (route) => route.fulfill({ json: { aiEnabled: false } }));
    await page.route('**/api/v1/unavailabilities', (route) => route.fulfill({ json: [] }));
    await signIn(page, 'Synthetic Member');
    const dates = await hold(page, '**/api/v1/unavailabilities');
    await page.goto('/unavailability');
    await page.getByLabel('First day').fill('2031-01-04');
    const then = page.getByText('No dates yet.');
    await goesThrough(page, dates, { what: 'Could not load your dates.', then, never: /No dates yet/ });
    await expect(page.getByLabel('First day')).toHaveValue('2031-01-04');
  });

  test('TC-SCRUM-182-19 when the AI gives no answer, Escala does not say that the message has no dates', async ({ page }) => {
    const view = { id: '18200000-0000-4000-8000-0000000000aa', referenceDate: '2031-01-02', periods: [] };
    await page.route('**/api/v1/unavailabilities', (route) => route.fulfill({ json: [] }));
    await page.route('**/api/v1/unavailability-messages/**', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { ...view, status: 'PROPOSED', method: 'FALLBACK' } })
        : route.fulfill({ status: 204 }),
    );
    await page.route('**/api/v1/unavailability-messages/settings', (route) => route.fulfill({ json: { aiEnabled: true } }));
    await page.route('**/api/v1/unavailability-messages', (route) =>
      route.fulfill({ status: 202, json: { ...view, status: 'PENDING', method: null } }),
    );
    await signIn(page, 'Synthetic Member');
    await page.goto('/unavailability');
    const text = page.getByLabel("When can't you serve?");
    await text.fill('não posso sábado de manhã');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(page.getByRole('status')).toHaveText(
      'Escala could not read your message this time. Your text is still here. Pick the dates below.',
    );
    await expect(page.getByText('No dates found')).toHaveCount(0);
    await expect(text).toHaveValue('não posso sábado de manhã');
    await expect(page.getByLabel('First day')).toBeVisible();
    expect(await axeAtBothWidths(page, 'the AI gave no answer')).toEqual([]);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 740 });
      expect([...(await cut(page)), ...(await small(page))], `${width} px`).toEqual([]);
    }
  });

  test('TC-SCRUM-182-18 the member form: no form without its member, and a new one keeps what was written', async ({ page }) => {
    const member = {
      id: 'm-1',
      fullName: 'Synthetic Simões',
      accessRole: 'MEMBER',
      active: true,
      rank: 'FIREFIGHTER_3RD_CLASS',
      serviceType: 'VOLUNTEER',
      rosterStatus: 'ACTIVE_ROSTER',
      withinAgeLimit: true,
      functions: ['CREW_MEMBER'],
      licences: [],
      certifications: [],
    };
    const TYPES = '**/api/v1/certification-types';
    await page.route(TYPES, (route) => route.fulfill({ json: [{ code: 'TAS', name: 'Tripulante de Ambulância de Socorro' }] }));
    await page.route('**/api/v1/members/m-1', (route) => route.fulfill({ json: member }));
    await signIn(page, 'Synthetic Admin');
    const one = await hold(page, '**/api/v1/members/m-1');
    await page.goto('/members/m-1/edit');
    const name = page.getByLabel('Name', { exact: true });
    await expect(name).toBeHidden();
    await goesThrough(page, one, { what: 'Could not load the member.', then: name, never: /Save member/ });
    await expect(name).toHaveValue('Synthetic Simões');

    const types = await hold(page, TYPES);
    await page.goto('/members/new');
    await name.fill('Synthetic Lopes');
    await types.fails();
    await expect(page.getByRole('alert')).toHaveText(`Could not load the certification types. ${NOT_ANSWERING}`);
    await page.getByRole('button', { name: 'Try again' }).click();
    await types.answers();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(name).toHaveValue('Synthetic Lopes');
  });

  test('TC-SCRUM-182-38 Members, with what expires, and Settings', async ({ page }) => {
    await signInAsAdmin(page);
    const members = await hold(page, (url) => /^\/api\/v1\/(members|expiring-certifications)$/.test(url.pathname));
    await page.goto('/members');
    await goesThrough(page, members, {
      what: 'Could not load the members.',
      then: page.locator('[data-member-id]').nth(PEOPLE.length - 1),
      never: /No members|Search by name/,
    });
    await expect(page.getByRole('region', { name: /^Expiring soon/ }).getByRole('link')).toHaveCount(2);

    const settings = await hold(page, /\/api\/v1\/(corps-settings|hour-limits)$/);
    await page.goto('/settings');
    await goesThrough(page, settings, {
      what: 'Could not load the settings.',
      then: page.getByRole('button', { name: 'Save changes' }),
      never: /Save changes/,
    });
  });

  test('TC-SCRUM-182-18 Settings: the changes', async ({ page }) => {
    await page.route('**/api/v1/hour-limits/history', (route) => route.fulfill({ json: [] }));
    await page.route('**/api/v1/corps-settings/history', (route) => route.fulfill({ json: [] }));
    await signIn(page, 'Synthetic Admin');
    const history = await hold(page, '**/api/v1/hour-limits/history');
    await page.goto('/settings');
    await history.fails();
    const changes = page.getByRole('region', { name: 'Changes', exact: true });
    await expect(changes.getByRole('alert')).toHaveText(`Could not load the changes. ${NOT_ANSWERING}`);
    await changes.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator(':focus')).toHaveCount(1); // Not lost with the button
    await history.answers();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible();
    await expect(changes).toContainText('No changes yet');
  });

  test('TC-SCRUM-182-18 a driver to add: nobody is free or refused before the members are here', async ({ page }) => {
    await openWeek(page, 'Synthetic Supervisor');
    await page.reload(); // Nothing of the members is kept
    const members = await hold(page, (url) => url.pathname === '/api/v1/members');
    await page.getByRole('button', { name: 'Edit schedule' }).click();
    await page.locator('.shift-card').filter({ hasText: 'Needs 1 driver' }).click();
    const panel = 'app-shift-panel';
    await page.locator(panel).getByRole('button', { name: /^Driver Nobody yet/ }).first().click();
    await goesThrough(page, members, {
      what: 'Could not load the members.',
      loading: 'Checking who can come…',
      root: panel,
      then: page.locator(panel).getByRole('button', { name: /^Assign / }).first(),
      never: /Nobody else|\d can('t)? come/,
    });
    // Everyone who is not offered has a reason, in words
    const refused = page.locator('.cant-come li');
    await expect(refused).toHaveText([
      "Eva Couto Said they can't come during this shift.",
      'Gil Nunes Past the active-roster age limit.',
    ]);
  });

  test('TC-SCRUM-182-18 a swap: the colleagues to ask, and one that is opened', async ({ page }) => {
    await openWithNotifications(page, 'Synthetic Member');
    const dialog = 'mat-dialog-container';
    const options = await hold(page, '**/api/v1/swaps/options?*');
    await page.locator('.shift-card').first().click();
    await page.getByRole('button', { name: 'Ask to swap' }).click();
    await goesThrough(page, options, {
      what: "Could not load your colleagues' shifts.",
      root: dialog,
      then: page.locator('.ask-colleague').first(),
      never: /Nobody with|Could not ask/,
    });
    await page.keyboard.press('Escape');
    await expect(page.locator(dialog)).toHaveCount(0);
  });

  test('TC-SCRUM-182-18 every state of the page is reached with the keyboard: "Try again" is the next stop', async ({ page }) => {
    await openWeek(page, 'Synthetic Member', { professional: true });
    const own = await hold(page, OWN);
    await page.goto('/extra-hours');
    await own.fails();
    const again = page.getByRole('button', { name: 'Try again' });
    await again.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Extra hours', exact: true })).toBeFocused();
    await expect(again).toHaveCount(0); // The one that was pressed, still there for an instant
    await own.noNetwork();
    await expect(again).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(again).toBeFocused();
    await expect(account(page)).toBeVisible();
    await expect(bell(page)).toBeVisible();
  });

  test.describe('with the service worker', () => {
    test.use({ serviceWorkers: 'allow' });

    test('TC-SCRUM-182-20 with no network the installed app says so, and "Try again" works once it is back', async ({
      page,
      context,
    }) => {
      await page.goto('/');
      await appKeptOffline(page);
      await signIn(page, 'Synthetic Member');
      await context.setOffline(true);
      // The service worker answers in the place of the server, with a 504 that is not the server's
      await page.goto('/unavailability');
      const alert = page.locator('main').getByRole('alert');
      await expect(alert).toHaveText(`Could not load your dates. ${NO_NETWORK}`);
      await context.setOffline(false);
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(alert).toHaveCount(0);
      await expect(page.getByText('No dates yet.').or(page.locator('.periods li').first())).toBeVisible();
    });
  });
});
