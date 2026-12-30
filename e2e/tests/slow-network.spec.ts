import { expect, test, type Page, type Route } from '@playwright/test';
import { axeAtBothWidths } from './axe';
import { cut, small, widestLetters } from './layout-checks';
import { bell, item, list, openWithNotifications, type MadeUpNotification } from './made-up-notifications';
import { openWeek, type MadeUpShift } from './made-up-week';
import { signIn, signOut } from './sign-in';

/**
 * What a slow network made false (SCRUM-221): the answers are held here until the test lets them go, so the moment that a fire
 * station with little network sees for seconds is there on every stack. Synthetic data only, and nothing is saved.
 */
const SIZES = [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 1280, height: 900 },
];

/** Holds what the page asks from that address. `go` answers all of it, and what is asked after that at once. */
async function hold(page: Page, address: string, method = 'GET') {
  const held: Route[] = [];
  let open = false;
  let asked = 0;
  await page.route(address, (route) => {
    if (route.request().method() !== method) {
      return route.fallback();
    }
    asked += 1;
    return open ? route.fallback() : void held.push(route);
  });
  return {
    times: () => asked,
    async go() {
      await expect.poll(() => held.length, { message: 'the page asks' }).toBeGreaterThan(0);
      open = true;
      await Promise.all(held.splice(0).map((route) => route.fallback()));
    },
  };
}

const DAY = (date: string) => ({ startsAt: `${date}T08:00:00Z`, endsAt: `${date}T20:00:00Z` });
/** Can they swap Saturday for Sunday? They said no on another device. And are they coming on Saturday? */
const ASKED: MadeUpNotification[] = [
  {
    id: 'swap',
    type: 'SWAP_REQUESTED',
    swapRequestId: 'swap-1',
    role: 'CREW_MEMBER',
    counterpartRole: 'CREW_MEMBER',
    ...DAY('2026-12-27'),
    previousStartsAt: '2026-12-26T08:00:00Z',
    previousEndsAt: '2026-12-26T20:00:00Z',
    createdAt: '2026-12-24T09:00:00Z',
    read: false,
  },
  {
    id: 'presence',
    type: 'SHIFT_CONFIRMATION_REQUESTED',
    slotId: 'sat-3',
    ...DAY('2026-12-26'),
    createdAt: '2026-12-24T08:55:00Z',
    read: false,
  },
];
const swapIs = (page: Page, status: string) =>
  page.route('**/api/v1/swaps/swap-1', (route) =>
    route.fulfill({ json: { id: 'swap-1', status, requesterName: 'Filipe Simões', colleagueName: 'Synthetic Member' } }),
  );

/** A week being prepared: the draft has who is on the shift by their id only. */
const PREPARED = {
  week: '2026-W53',
  updatedAt: '2026-12-24T09:00:00Z',
  shifts: [
    {
      key: 'new-1',
      id: null,
      dutyDate: '2026-12-29',
      period: 'DAY',
      ...DAY('2026-12-29'),
      crew: [{ role: 'CREW_MEMBER', count: 1, requiresTas: false }],
      assigned: [{ memberId: 'm-sofia-lemos', role: 'CREW_MEMBER', requiresTas: false }],
    },
  ],
};

/** Every button of the list and where it is, in words. */
const places = (page: Page) =>
  list(page)
    .getByRole('listitem')
    .getByRole('button')
    .evaluateAll((all) => all.map((each) => `${each.textContent?.trim()} ${Math.round(each.getBoundingClientRect().top)}`));

/** The member's own record, which says if they are a professional: only they have "Extra hours" in the bar. */
const RECORD = '**/api/v1/members/*';
const entries = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link');
const entry = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

/** Each entry of the bar that can be pressed, from where to where it goes. */
const spots = (page: Page) =>
  entries(page).evaluateAll((all) =>
    all.map((each) => {
      const { left, right, top } = each.getBoundingClientRect();
      return { name: each.textContent, left, right, top };
    }),
  );

for (const size of SIZES) {
  test.describe(`On a slow network, at ${size.width} px`, () => {
    test.use({ viewport: size, actionTimeout: 15_000 });

    test('TC-SCRUM-221-19 a swap already declined never offers "Accept", and the list comes once, in its order', async ({ page }) => {
      const sent = await openWithNotifications(page, 'Synthetic Member', ASKED);
      await swapIs(page, 'DECLINED');
      const swap = await hold(page, '**/api/v1/swaps/swap-1');
      await bell(page).click();
      await expect(list(page).getByText('Loading notifications')).toBeAttached();
      await expect(list(page).getByRole('listitem')).toHaveCount(0);
      await expect(list(page).getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
      expect(await axeAtBothWidths(page, 'the list while it loads')).toEqual([]);
      await page.setViewportSize(size);

      await swap.go();
      await expect(item(page, 'Swap with Filipe Simões?').getByRole('status')).toHaveText('You declined this swap.');
      await expect(list(page).getByRole('button', { name: 'Accept' })).toHaveCount(0);
      const first = await places(page);
      expect(first[0]).toContain('Confirm your shift');
      await page.waitForTimeout(500);
      expect(await places(page)).toEqual(first);
      expect([...(await cut(page, '', '.panel')), ...(await small(page, '.panel'))]).toEqual([]);
      expect(sent).toEqual([]);
    });

    test('TC-SCRUM-221-19 a swap that still waits has "Accept" from the first moment, and the next time at once', async ({ page }) => {
      await openWithNotifications(page, 'Synthetic Member', ASKED);
      const swap = await hold(page, '**/api/v1/swaps/swap-1');
      await bell(page).click();
      await expect(list(page).getByText('Loading notifications')).toBeAttached();
      await swap.go();
      await expect(item(page, 'Filipe Simões').getByRole('button', { name: 'Accept' })).toBeEnabled();
      const first = await places(page);
      await page.waitForTimeout(500);
      expect(await places(page)).toEqual(first);

      await page.keyboard.press('Escape');
      await expect(list(page)).toHaveCount(0);
      await hold(page, '**/api/v1/swaps/swap-1'); // Never answered: it is read again, and the list does not wait for it
      await bell(page).click();
      await expect(item(page, 'Filipe Simões').getByRole('button', { name: 'Accept' })).toBeEnabled();
    });

    test('TC-SCRUM-221-23 a week seen empty and published since then says "Loading…", never "No shifts yet"', async ({ page }) => {
      const later: Record<string, MadeUpShift[]> = {};
      await openWeek(page, 'Synthetic Member', { later });
      const status = page.locator('output.week-status');
      const next = page.getByRole('button', { name: 'Next week', exact: true });
      await next.click();
      await expect(status).toHaveText('No shifts yet');
      await next.click();
      await expect(page).toHaveURL(/week=2027-W01/);
      await expect(page.getByText('You have no shifts this week.')).toBeVisible();

      later['2026-W53'] = [{ id: 'new-year', date: '2027-01-01', places: [{ role: 'CREW_MEMBER', name: 'me' }] }];
      const week = await hold(page, '**/api/v1/piquetes?week=2026-W53');
      await page.getByRole('button', { name: 'Previous week', exact: true }).click();
      await expect(status).toHaveText('Loading…');
      await expect(page.getByText(/no shifts/i)).toHaveCount(0);
      expect(await axeAtBothWidths(page, 'a week seen before, while it loads')).toEqual([]);
      await page.setViewportSize(size);
      await week.go();
      await expect(status).toHaveText('Published');
      await expect(page.locator('.shift-card').first()).toBeVisible();
    });

    for (const professional of [true, false]) {
      const who = professional ? 'professional' : 'volunteer';
      test(`TC-SCRUM-221-24 opened again, the bar of a ${who} has its entries from the first moment, and they stay where they are`, async ({ page }) => {
        await openWeek(page, 'Synthetic Member', { professional });
        await expect(entries(page)).toHaveCount(professional ? 3 : 2);
        const known = await spots(page);

        const record = await hold(page, RECORD);
        await page.reload();
        await expect(entries(page)).toHaveCount(known.length);
        expect(await spots(page)).toEqual(known);
        await record.go();
        await page.waitForTimeout(300);
        expect(await spots(page)).toEqual(known);
      });
    }

    test('TC-SCRUM-221-27 the first time, the place of "Extra hours" is empty until it is known, and "When I can\'t" stays under the finger', async ({ page }) => {
      await openWeek(page, 'Synthetic Member', { professional: true });
      await expect(entry(page, 'Extra hours')).toBeVisible();
      await signOut(page);
      expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([]); // TC-SCRUM-221-25: nothing stays here
      const record = await hold(page, RECORD);
      await signIn(page, 'Synthetic Member');

      await expect(entries(page)).toHaveCount(2);
      const before = await spots(page);
      const [, cant] = before;
      const middle = cant.top + 20;
      await page.mouse.click(cant.right + 20, middle); // The empty place
      await expect(page).toHaveURL(/\/$/);
      expect(await axeAtBothWidths(page, 'the bar with an empty place')).toEqual([]);
      await page.setViewportSize(size);

      await record.go();
      await expect(entry(page, 'Extra hours')).toBeVisible();
      expect((await spots(page)).slice(0, 2)).toEqual(before);
      await page.mouse.click(cant.right - 4, middle);
      await expect(page).toHaveURL(/\/unavailability$/);
    });

    test('TC-SCRUM-221-28 a past week says "Loading…" until it is here, and no button moves when it comes', async ({ page }) => {
      const past: MadeUpShift = { id: 'past', date: '2026-12-16', places: [{ role: 'CREW_MEMBER', name: 'me' }] };
      await openWeek(page, 'Synthetic Supervisor', { later: { '2026-W51': [past] } });
      await widestLetters(page); // At 320 px the sentence then has two lines, in the same bar
      const week = await hold(page, '**/api/v1/piquetes?week=2026-W51');
      await page.getByRole('button', { name: 'Previous week', exact: true }).click();
      const status = page.locator('output.week-status');
      await expect(status).toHaveText('Loading…');
      await expect(page.getByText(/no shifts/i)).toHaveCount(0);
      const edges = (what: string) =>
        page.locator(what).evaluateAll((all) =>
          all.map((each) => {
            const { top, bottom } = each.getBoundingClientRect();
            return [Math.round(top), Math.round(bottom)];
          }),
        );
      const buttons = await edges('main button:visible');
      const bar = await edges('.publish-bar'); // On a phone, with the status

      await week.go();
      await expect(status).toHaveText("Past week · can't be changed");
      await expect(page.locator('.shift-card').first()).toBeVisible();
      expect((await edges('main button:visible')).slice(0, buttons.length)).toEqual(buttons); // The shift comes after them
      expect(await edges('.publish-bar')).toEqual(bar);
      expect(await cut(page, '', '.week-status')).toEqual([]);
    });

    test('TC-SCRUM-221-20 "Remove" pressed twice removes once, and does not say that it could not', async ({ page }) => {
      await openWeek(page, 'Synthetic Member');
      let periods = ['2027-01-04', '2027-01-11'].map((day) => ({ id: day, startsAt: `${day}T00:00:00Z`, endsAt: `${day}T12:00:00Z` }));
      await page.route('**/api/v1/unavailability-messages/settings', (route) => route.fulfill({ json: { aiEnabled: false } }));
      await page.route('**/api/v1/unavailabilities', (route) => route.fulfill({ json: periods }));
      await page.route('**/api/v1/unavailabilities/*', (route) => {
        const id = new URL(route.request().url()).pathname.split('/').at(-1);
        const there = periods.some((each) => each.id === id);
        periods = periods.filter((each) => each.id !== id);
        return route.fulfill({ status: there ? 204 : 404 }); // As the API: the second time there is nothing to remove
      });
      const removal = await hold(page, '**/api/v1/unavailabilities/*', 'DELETE');
      await page.goto('/unavailability');
      const remove = page.getByRole('button', { name: /^Remove Monday 4 January/ });
      await remove.click();
      await expect(remove).toBeDisabled();
      await remove.click({ force: true });
      const again = await hold(page, '**/api/v1/unavailabilities'); // The list takes its time too
      await removal.go();
      await expect(remove).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(1);
      await again.go();
      await expect(page.getByRole('heading', { name: "Dates I can't serve" })).toBeFocused();
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(removal.times()).toBe(1);
    });

    test('TC-SCRUM-221-21 a shift opened before the members are here says "Loading…", not "Unknown member"', async ({ page }) => {
      await openWeek(page, 'Synthetic Supervisor');
      await page.route('**/api/v1/schedule-drafts/2026-W53', (route) =>
        route.request().method() === 'GET' ? route.fulfill({ json: PREPARED }) : route.fallback(),
      );
      const members = await hold(page, '**/api/v1/members');
      await page.goto('/?week=2026-W53');
      await page.locator('[data-shift-id]').last().click();
      const shift = page.getByRole('region', { name: 'Shift details' });
      await expect(shift.getByRole('list', { name: 'On this shift' })).toContainText('Loading…');
      await expect(shift).not.toContainText('Unknown member');
      await members.go();
      await expect(shift.getByRole('list', { name: 'On this shift' })).toContainText('Sofia Lemos');
    });
  });
}
