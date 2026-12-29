import { expect, test } from '@playwright/test';
import { apiAnswersKept, appKeptOffline } from './service-worker';
import { account, signIn } from './sign-in';

/** The Schedule with no network, as on a phone: with the service worker, which the other tests block (SCRUM-184). */
test.describe('Schedule offline (SCRUM-184)', () => {
  test.use({ serviceWorkers: 'allow' });

  test('TC-SCRUM-184-08 with no network, the week already opened says "You are offline" and when it was loaded; signing out leaves no week on the device (RNF06)', async ({
    page,
    context,
  }) => {
    // The week is loaded two hours ago by the page's clock, so that time is not the time it is opened offline
    const loadedAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await page.clock.setFixedTime(loadedAt);
    await page.goto('/');
    await appKeptOffline(page);
    await signIn(page, 'Synthetic Member');
    const lastWeek = () => page.evaluate(() => localStorage.getItem('escala.lastPiquetes') ?? '');
    await expect.poll(lastWeek).toContain(loadedAt.toISOString());

    await context.setOffline(true);
    await page.clock.setFixedTime(new Date());
    await page.reload();
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', timeStyle: 'short' }).format(loadedAt);
    await expect(page.locator('p.notice')).toHaveText(
      new RegExp(`^You are offline\\. Showing the last loaded roster, last updated( on .+)? at ${clock}\\.$`),
    );
    expect(await lastWeek()).toContain(loadedAt.toISOString());

    await account(page).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
    expect(await lastWeek()).toBe('');
    expect(await apiAnswersKept(page)).toEqual([]);
  });
});
