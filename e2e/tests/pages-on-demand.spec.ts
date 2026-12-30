import { expect, test, type Page } from '@playwright/test';
import { animationsDone, axe, axeAtBothWidths } from './axe';
import { cut } from './layout-checks';
import { SUPERVISOR_TOLD, bell, item, list, openWithNotifications } from './made-up-notifications';
import { openWeek } from './made-up-week';
import { appKeptOffline } from './service-worker';
import { signIn, signOut } from './sign-in';

/**
 * The first visit downloads only the Schedule; the files of the other pages, and of the boxes to write a time, come when
 * they are opened (SCRUM-190). In a browser, because it is about the files of the build: how they come when the network
 * is slow, when there is none, and when a new version took the old ones off the server. Synthetic data only.
 */

/** What is not in the first file (main-*.js). */
const LATER_FILES = '**/chunk-*.js';

const PHONE = { width: 360, height: 740 };
const COMPUTER = { width: 1280, height: 900 };

const title = (page: Page, name: string) => page.getByRole('heading', { level: 1, name, exact: true });
const bar = (page: Page) => page.locator('nav[aria-label="Main"]:visible');
const link = (page: Page, name: string) => bar(page).getByRole('link', { name, exact: true });
const loading = (page: Page) => page.locator('main').getByText('Loading…', { exact: true });

/** The files asked for from now on wait for what this returns to be called. */
async function holdFiles(page: Page): Promise<() => void> {
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(LATER_FILES, async (route) => {
    await held;
    await route.continue();
  });
  return () => release();
}

/** Where the bar is, and the column of the page under it. */
async function frame(page: Page) {
  const [menu, main] = [await bar(page).boundingBox(), await page.locator('main').boundingBox()];
  return { menu, left: main!.x, top: main!.y, width: main!.width };
}

test.describe('Pages on demand (SCRUM-190)', () => {
  test('TC-SCRUM-190-01 the first visit, and a shift that is opened, ask for no file of another page', async ({ page }) => {
    const later: string[] = [];
    page.on('request', (request) => {
      if (/\/chunk-[^/]+\.js$/.test(request.url())) {
        later.push(request.url());
      }
    });
    await page.setViewportSize(PHONE);
    await openWeek(page, 'Synthetic Member');
    await page.locator('app-shift-card').first().click();
    await expect(page.getByRole('list', { name: 'On this shift' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(later).toEqual([]);
  });

  for (const size of [PHONE, COMPUTER]) {
    test(`TC-SCRUM-190-02 a page opened for the first time shows the bar and "Loading…" at once, and nothing jumps when it comes, at ${size.width} px`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      const opens = async (name: string, press = link(page, name)) => {
        const release = await holdFiles(page);
        const { menu } = await frame(page);
        await press.click();
        await expect(loading(page), name).toBeVisible();
        await expect(page.locator('main h1, main app-week-schedule'), name).toHaveCount(0);
        const waiting = await frame(page);
        expect(waiting.menu, name).toEqual(menu);
        release();
        await expect(title(page, name)).toBeVisible();
        expect(await frame(page), name).toEqual(waiting);
        await page.unroute(LATER_FILES);
      };

      await signIn(page, 'Synthetic Admin');
      for (const name of ["When I can't", 'Members', 'Settings']) {
        await opens(name);
        // The focus stays on the link that was pressed, and the tab says which page it is (SCRUM-189)
        await expect(link(page, name)).toBeFocused();
        await expect(link(page, name)).toHaveAttribute('aria-current', 'page');
        await expect(page).toHaveTitle(`${name} – Escala`);
      }
      await link(page, 'Members').click();
      await opens('Register member', page.getByRole('link', { name: 'Register member' }));

      await signOut(page);
      await signIn(page, 'Synthetic Supervisor');
      await opens('Extra hours');
    });
  }

  test('TC-SCRUM-190-03 with no network and nothing kept, the page says so; "Try again" opens it when the network is back', async ({
    page,
    context,
  }) => {
    await page.setViewportSize(PHONE);
    await signIn(page, 'Synthetic Member');
    await context.setOffline(true);
    await link(page, "When I can't").click();
    await expect(title(page, 'This page did not open')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText('There is no network. Check it, then try again.');
    await expect(bar(page)).toBeVisible();
    expect(await axeAtBothWidths(page, 'This page did not open')).toEqual([]);

    // Still no network: the app stays, and does not become the browser's own error
    const tryAgain = page.getByRole('button', { name: 'Try again' });
    await tryAgain.click();
    await expect(page.getByRole('alert')).toHaveText('There is no network. Check it, then try again.');
    await expect(tryAgain).toBeFocused();

    await context.setOffline(false);
    await tryAgain.click();
    await expect(title(page, "When I can't")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/unavailability');
  });

  test('TC-SCRUM-190-04 when a new version took the files of the page off the server, "Reload" opens it', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await signIn(page, 'Synthetic Member');
    // nginx answers a file it does not have with index.html and 200. Not kept by the browser here: the new version's
    // files have other names, and in this test they have the same.
    const missing = await page.request.get('/chunk-of-an-old-version.js');
    expect(missing.headers()['content-type']).toContain('text/html');
    const headers = { 'content-type': 'text/html', 'cache-control': 'no-store' };
    const body = await missing.text();
    await page.route(LATER_FILES, (route) => route.fulfill({ headers, body }));
    await link(page, "When I can't").click();
    await expect(title(page, 'This page did not open')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText('Reload to open it. There may be a new version of Escala.');

    await page.unroute(LATER_FILES);
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(title(page, "When I can't")).toBeVisible();
  });

  test('TC-SCRUM-190-05 going back to the Schedule while a page is coming keeps the Schedule', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openWeek(page, 'Synthetic Supervisor');
    const release = await holdFiles(page);
    await link(page, 'Members').click();
    await expect(loading(page)).toBeVisible();
    await link(page, 'Schedule').click();
    await expect(page.locator('app-shift-card').first()).toBeVisible();

    const came = page.waitForResponse(LATER_FILES);
    release();
    await came;
    await page.waitForTimeout(300);
    await expect(page.locator('app-shift-card').first()).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/');

    await link(page, 'Members').click();
    await expect(title(page, 'Members')).toBeVisible();
  });

  for (const size of [PHONE, COMPUTER]) {
    test(`TC-SCRUM-190-06 the times of a new shift are "Loading…" in the place of their boxes; the dialog and its focus do not move, at ${size.width} px`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openWeek(page, 'Synthetic Supervisor');
      await page.getByRole('button', { name: 'Edit schedule' }).click();
      const release = await holdFiles(page);
      await page.getByRole('button', { name: /^Add shift on / }).last().click();
      const dialog = page.getByRole('dialog', { name: 'Add shift' });
      await expect(dialog.getByText('Loading…')).toBeVisible();
      await expect(dialog.getByRole('heading', { name: 'Add shift' })).toBeFocused();
      await animationsDone(page);
      const roles = dialog.getByRole('group', { name: 'Roles this shift needs' });
      const before = await roles.boundingBox();

      release();
      await expect(dialog.getByLabel('Start')).toBeVisible();
      await expect(dialog.getByLabel('End')).toBeVisible();
      expect(await roles.boundingBox()).toEqual(before);
      await expect(dialog.getByRole('heading', { name: 'Add shift' })).toBeFocused();
    });

    test(`TC-SCRUM-190-07 when the boxes of the times do not come, "Add shift" and "Edit times and places" say so, at ${size.width} px`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openWeek(page, 'Synthetic Supervisor');
      await page.getByRole('button', { name: 'Edit schedule' }).click();
      await page.route(LATER_FILES, (route) => route.abort());
      const says = page.getByRole('alert').filter({ hasText: 'Could not load the times. Check your network, then reload the page.' });
      const fits = async (root: string) => {
        await expect(says).toBeVisible();
        expect(await axe(page, root)).toEqual([]);
        expect(await cut(page, '.cdk-focus-trap-anchor, .mat-mdc-dialog-component-host, .mat-ripple', root)).toEqual([]);
      };

      await page.getByRole('button', { name: /^Add shift on / }).last().click();
      await fits('mat-dialog-container');
      await page.keyboard.press('Escape');

      await page.locator('[data-shift-id="sat"]').first().click();
      await page.getByRole('button', { name: 'Edit times and places' }).click();
      await fits('app-shift-times');
      await expect(page.getByRole('group', { name: 'Roles this shift needs' })).toBeVisible();
    });
  }

  test('TC-SCRUM-190-08 "Extra hours" opened from the notifications of a phone, with a slow network, stays and leaves one step in the history', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await page.route('**/api/v1/extra-hours/reviews', (route) => route.fulfill({ json: { toDecide: [], decided: [] } }));
    await openWithNotifications(page, 'Synthetic Supervisor', SUPERVISOR_TOLD);
    const entries = () => page.evaluate(() => history.length);
    const before = await entries();
    const release = await holdFiles(page);
    await bell(page).click();
    await item(page, 'Extra hours to approve').getByRole('button').first().click();
    await expect(list(page)).toBeHidden();
    await expect(loading(page)).toBeVisible();
    await page.waitForTimeout(500);
    release();
    await expect(title(page, 'Extra hours')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/extra-hours');
    expect(await entries()).toBe(before + 1);
    await page.goBack();
    await expect(page.locator('app-shift-card').first()).toBeVisible();
  });

  test.describe('with the service worker', () => {
    test.use({ serviceWorkers: 'allow' });

    test('TC-SCRUM-190-09 after the first visit every page opens with no network, from its link and loaded again (RNF06)', async ({
      page,
      context,
    }) => {
      await page.goto('/');
      await appKeptOffline(page);
      const opensOffline = async (names: string[]) => {
        await context.setOffline(true);
        for (const name of names) {
          await link(page, name).click();
          await expect(title(page, name)).toBeVisible();
          await page.reload();
          await expect(title(page, name)).toBeVisible();
        }
      };

      await signIn(page, 'Synthetic Supervisor');
      await page.getByRole('button', { name: 'Next week' }).click();
      await expect(page.locator('.add-slot').first()).toBeVisible();
      await context.setOffline(true);
      await page.locator('.add-slot').first().click();
      await expect(page.getByRole('dialog', { name: 'Add shift' }).getByLabel('Start')).toBeVisible();
      await page.keyboard.press('Escape');
      await opensOffline(['Extra hours']);

      await context.setOffline(false);
      await signOut(page);
      await signIn(page, 'Synthetic Admin');
      await opensOffline(["When I can't", 'Members', 'Settings']);
      await page.goto('/members/new');
      await expect(title(page, 'Register member')).toBeVisible();
    });
  });
});
