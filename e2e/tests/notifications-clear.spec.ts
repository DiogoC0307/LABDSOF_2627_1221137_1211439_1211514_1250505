import { expect, test, type Page } from '@playwright/test';
import { animationsDone, axe } from './axe';
import { cut, small, widestLetters } from './layout-checks';
import { bell, item, list, openWithNotifications } from './made-up-notifications';

/**
 * Clearing notifications, one or all, and "Undo" (SCRUM-228), on made-up notifications: see made-up-notifications.ts. In a
 * browser, because jsdom has no layout, no Tab and no touch.
 */

const PHONE = { width: 360, height: 740 };
const COMPUTER = { width: 1280, height: 900 };

const inGroup = (page: Page, name: string) => page.getByRole('list', { name }).getByRole('listitem');
const titles = (page: Page) => list(page).locator('.row-title').allTextContents();
const clearOf = (page: Page, text: string) => item(page, text).getByRole('button', { name: /^Clear / });
const button = (page: Page, name: string) => list(page).getByRole('button', { name, exact: true });
const message = (page: Page) => list(page).locator('.cleared output');

test.describe('Clearing notifications (SCRUM-228)', () => {
  test('TC-SCRUM-228-09 on a phone, "Clear" takes one off and "Clear all" the others; "Undo" brings them back as they were', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const sent = await openWithNotifications(page, 'Synthetic Member');
    await bell(page).click();
    await expect(inGroup(page, 'Need your answer')).toHaveCount(3);
    const before = await titles(page);
    const unread = await bell(page).getAttribute('aria-label');

    await expect(inGroup(page, 'Need your answer').getByRole('button', { name: /^Clear/ })).toHaveCount(0);
    await clearOf(page, 'Swap done').click();
    await expect(item(page, 'Swap done')).toHaveCount(0);
    await expect(message(page)).toHaveText('Notification cleared.');
    await button(page, 'Undo').click();
    await expect.poll(() => titles(page)).toEqual(before);
    await expect(message(page)).toHaveText('Back on your list.');

    await button(page, 'Clear all').click();
    await expect(inGroup(page, 'Earlier')).toHaveCount(0);
    await expect(inGroup(page, 'Need your answer')).toHaveCount(3);
    await expect(message(page)).toHaveText('Notifications cleared.');
    await button(page, 'Undo').click();
    await expect.poll(() => titles(page)).toEqual(before);
    await expect(bell(page)).toHaveAttribute('aria-label', unread!);
    expect(sent).toEqual([
      'POST notifications/swap-done/clear',
      'POST notifications/clear/undo {"clearedAt":"2026-12-24T10:00:00.000001Z"}',
      'POST notifications/clear {"upTo":"2026-12-24T09:55:00Z"}',
      'POST notifications/clear/undo {"clearedAt":"2026-12-24T10:00:00.000002Z"}',
    ]);

    // Opened again, what was cleared is still gone
    await clearOf(page, 'Schedule published').click();
    await expect(message(page)).toHaveText('Notification cleared.');
    await page.reload();
    await bell(page).click();
    await expect(item(page, 'Swap done')).toBeVisible();
    await expect(item(page, 'Schedule published')).toHaveCount(0);
  });

  test('TC-SCRUM-228-06 without network it goes back to its place, and the reason is on the screen, at 360 px', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openWithNotifications(page, 'Synthetic Member');
    await bell(page).click();
    await expect(item(page, 'Swap done')).toBeVisible();
    const before = await titles(page);
    await page.route(/\/notifications\/(?:[^/]+\/)?clear$/, (route) => route.abort('internetdisconnected'));
    for (const [target, text] of [
      [clearOf(page, 'Swap done'), 'Could not clear the notification. There is no network. Check it, then try again.'],
      [button(page, 'Clear all'), 'Could not clear the notifications. There is no network. Check it, then try again.'],
    ] as const) {
      await target.click();
      await expect(message(page)).toHaveText(text);
      await expect(message(page)).toBeInViewport({ ratio: 1 });
      expect(await titles(page)).toEqual(before);
      await expect(button(page, 'Undo')).toHaveCount(0);
    }
    expect(await axe(page, 'Not cleared')).toEqual([]);
  });

  for (const size of [PHONE, COMPUTER]) {
    test(`TC-SCRUM-228-16 with the keyboard only, the focus goes to the next one, and "Undo" can be reached, at ${size.width} px`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openWithNotifications(page, 'Synthetic Member');
      await bell(page).focus();
      await page.keyboard.press('Enter');
      const title = list(page).getByRole('heading', { name: 'Notifications' });
      await expect(title).toBeFocused();
      const tabTo = async (target: ReturnType<typeof clearOf>, key = 'Tab') => {
        for (let n = 0; n < 20 && !(await target.evaluate((each) => each === document.activeElement)); n++) {
          await page.keyboard.press(key);
        }
        await expect(target).toBeFocused();
      };

      await tabTo(clearOf(page, 'Schedule published'));
      await page.keyboard.press('Enter');
      const next = item(page, 'Swap done').getByRole('button').first();
      await expect(next).toBeFocused();
      expect(await next.evaluate((each) => getComputedStyle(each).outlineStyle)).toBe('solid');
      await tabTo(button(page, 'Undo'));
      await page.keyboard.press('Enter');
      await expect(item(page, 'Schedule published').getByRole('button').first()).toBeFocused();

      await tabTo(button(page, 'Clear all'), 'Shift+Tab');
      await page.keyboard.press('Space');
      await expect(message(page)).toHaveText('Notifications cleared.');
      await expect(title).toBeFocused();
      // "Undo" is the last thing of the list, so back from its start it is there
      await tabTo(button(page, 'Undo'), 'Shift+Tab');
      expect(await axe(page, 'Cleared')).toEqual([]);
      await page.keyboard.press('Enter');
      await expect(inGroup(page, 'Earlier')).toHaveCount(2);
      await expect(title).toBeFocused();
    });
  }

  test('TC-SCRUM-228-14 at 320, 360 and 1280 px, "Clear" is 44 px or more and apart from what opens it, and nothing is cut', async ({ page }) => {
    await openWithNotifications(page, 'Synthetic Member');
    for (const text of ['100%', '200%', '100%, widest letters', '200%, widest letters']) {
      if (text === '100%, widest letters') {
        await widestLetters(page);
      }
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), text.slice(0, 4));
      for (const size of [{ width: 320, height: 640 }, PHONE, COMPUTER]) {
        const where = `${size.width} px, ${text}`;
        await page.setViewportSize(size);
        await bell(page).click();
        await clearOf(page, 'Schedule published').click();
        await expect(button(page, 'Undo')).toBeVisible();
        await animationsDone(page);
        expect(await cut(page, '.cdk-focus-trap-anchor, .mat-ripple', '.panel'), `${where}: cut`).toEqual([]);
        expect(await small(page, '.panel'), `${where}: under 44 px`).toEqual([]);
        await expect(button(page, 'Undo'), where).toBeInViewport({ ratio: 1 });

        const row = (await item(page, 'Swap done').getByRole('button').first().boundingBox())!;
        const clear = (await clearOf(page, 'Swap done').boundingBox())!;
        const beside = clear.x >= row.x + row.width - 0.5;
        const under = clear.y >= row.y + row.height - 0.5;
        expect(beside || under, `${where}: on the notification`).toBe(true);
        expect(under, `${where}: under it only with large text`).toBe(text.startsWith('200%'));

        await button(page, 'Undo').click();
        await expect(item(page, 'Schedule published')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(list(page)).toBeHidden();
      }
    }
  });

  test('TC-SCRUM-228-15 with the last one cleared, "You\'re all caught up", and "Undo" is still there, at 360 and 1280 px', async ({ page }) => {
    const only = { id: 'only', type: 'WEEKLY_SCHEDULE_PUBLISHED', shiftCount: 3, createdAt: '2026-12-24T09:55:00Z', read: false };
    await openWithNotifications(page, 'Synthetic Member', [only]);
    for (const size of [PHONE, COMPUTER]) {
      await page.setViewportSize(size);
      await bell(page).click();
      await clearOf(page, 'Schedule published').click();
      if (size === PHONE) {
        const undo = (await button(page, 'Undo').boundingBox())!;
        expect(undo.y + undo.height, 'at the bottom of the phone, as with a list').toBeGreaterThan(PHONE.height - 40);
      }
      await expect(list(page).getByText("You're all caught up")).toBeVisible();
      await expect(list(page).getByRole('heading', { name: 'Notifications' })).toBeFocused();
      await expect(bell(page)).toHaveAttribute('aria-label', 'Notifications');
      expect(await axe(page, 'All cleared')).toEqual([]);
      await button(page, 'Undo').click();
      await expect(item(page, 'Schedule published')).toBeVisible();
      await expect(bell(page)).toHaveAttribute('aria-label', 'Notifications, 1 unread');
      await page.keyboard.press('Escape');
    }
  });
});
