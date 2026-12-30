import { expect, test, type Page } from '@playwright/test';
import { animationsDone, axe } from './axe';
import { bell, item, list, openWithNotifications } from './made-up-notifications';
import type { MadeUpShift } from './made-up-week';

/**
 * A notification of the member's own shifts opens the week it is about, and Back returns (SCRUM-221), on the made-up
 * week of 24 December 2026. In a browser, because jsdom has no history to go back in and no layout.
 */

const PHONE = { width: 360, height: 740 };

const shift = (id: string, date: string, name: string): MadeUpShift => ({ id, date, places: [{ role: 'CREW_MEMBER', name }] });
const LATER = {
  '2026-W53': [shift('new-year', '2026-12-31', 'me'), shift('sat-2', '2027-01-02', 'Filipe Simões')],
  '2027-W01': [shift('in-two-weeks', '2027-01-06', 'me')],
};
const told = (id: string, type: string, week: string, minute: number) => ({
  id,
  type,
  week,
  shiftCount: 1,
  startsAt: '2027-01-06T08:00:00Z',
  endsAt: '2027-01-06T20:00:00Z',
  createdAt: `2026-12-24T09:${minute}:00Z`,
  read: false,
});
const TOLD = [
  told('two-weeks', 'WEEKLY_SCHEDULE_PUBLISHED', '2027-W01', 50),
  told('next-week', 'WEEKLY_SCHEDULE_PUBLISHED', '2026-W53', 40),
  told('added', 'ADDED_TO_SHIFT', '2027-W01', 30),
];

const week = (page: Page) => page.locator('.week-heading');
const card = (page: Page, id: string) => page.locator(`[data-shift-id="${id}"]`);

/** That week is on the page, in My Shifts, and the focus is on its name. */
async function isOpen(page: Page, name: string, id: string): Promise<void> {
  await expect(list(page)).toBeHidden();
  await expect(card(page, id)).toBeVisible();
  await expect(week(page)).toHaveText(new RegExp(name));
  await expect(week(page)).toHaveAccessibleName(new RegExp(name)); // What a screen reader says of it
  await expect(week(page)).toBeFocused();
  await expect(week(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'My Shifts' })).toHaveAttribute('aria-pressed', 'true');
}

test.describe('The week of a notification (SCRUM-221)', () => {
  test.use({ actionTimeout: 15_000 });

  test('TC-SCRUM-221-01 on a phone one tap goes from the bell to the shifts of that week, and Back returns to where it was', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const sent = await openWithNotifications(page, 'Synthetic Member', TOLD, undefined, { later: LATER });
    const entries = () => page.evaluate(() => history.length);
    const before = await entries();

    // From this week, at its end, in the weekly schedule
    await page.getByRole('button', { name: 'Weekly Schedule' }).click();
    await card(page, 'sun').scrollIntoViewIfNeeded();
    await bell(page).click();
    await item(page, '4 – 10 January 2027').getByRole('button').first().click();
    await isOpen(page, 'In 2 weeks 4 – 10 January 2027', 'in-two-weeks');
    expect(sent).toEqual(['POST notifications/two-weeks/read']);
    expect(await entries()).toBe(before + 1); // The step of the list is the week's now
    await animationsDone(page);
    expect(await axe(page, 'The week of a notification')).toEqual([]);

    // Back: the week and the view it was opened from, and the list stays closed
    await page.goBack();
    await expect(card(page, 'sun')).toBeVisible();
    await expect(week(page)).toHaveText(/This week/);
    await expect(page.getByRole('button', { name: 'Weekly Schedule' })).toHaveAttribute('aria-pressed', 'true');
    await expect(list(page)).toBeHidden();

    // From another page, and Back to it; a reload keeps the week
    await page.getByRole('link', { name: "When I can't" }).click();
    await expect(page.getByRole('heading', { name: "When I can't" })).toBeVisible();
    await bell(page).click();
    await item(page, 'You were assigned to a shift').getByRole('button').first().click();
    await isOpen(page, 'In 2 weeks', 'in-two-weeks');
    await page.reload();
    await expect(card(page, 'in-two-weeks')).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: "When I can't" })).toBeVisible();
  });

  test('TC-SCRUM-221-03 on a phone, a notification of the week on the screen loads it again and leaves no step, also after the arrows', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const later: Record<string, MadeUpShift[]> = {};
    await openWithNotifications(page, 'Synthetic Member', TOLD, undefined, { later });
    const tap = async () => {
      await bell(page).click();
      await item(page, '28 Dec 2026 – 3 Jan 2027').getByRole('button').first().click();
    };

    // On next week, still with nothing; it is published while the page is open
    await page.getByRole('button', { name: 'Next week', exact: true }).click();
    await expect(page.getByText('You have no shifts this week.')).toBeVisible();
    Object.assign(later, LATER);
    await tap();
    await isOpen(page, 'Next week', 'new-year');

    // The arrows go away from it, and the same notification returns
    await page.getByRole('button', { name: 'Next week', exact: true }).click();
    await expect(card(page, 'in-two-weeks')).toBeVisible();
    await tap();
    await isOpen(page, 'Next week', 'new-year');
    await page.goBack();
    await expect(card(page, 'in-two-weeks')).toBeVisible(); // Where the arrows had left it, at once
  });

  test('TC-SCRUM-221-04 on a computer, with the keyboard only, the focus goes to the week that opened, and Back returns', async ({
    page,
  }) => {
    await openWithNotifications(page, 'Synthetic Member', TOLD, undefined, { later: LATER });
    await bell(page).focus();
    await page.keyboard.press('Enter');
    await expect(list(page).getByRole('heading', { name: 'Notifications' })).toBeFocused();
    const row = item(page, '4 – 10 January 2027').getByRole('button').first();
    for (let presses = 0; presses < 10 && !(await row.evaluate((each) => each === document.activeElement)); presses++) {
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    await isOpen(page, 'In 2 weeks 4 – 10 January 2027', 'in-two-weeks');
    expect(await week(page).evaluate((each) => getComputedStyle(each).outlineStyle), 'the ring of the focus').not.toBe('none');
    expect(await axe(page, 'The week of a notification, computer')).toEqual([]);

    // On from there: the button of the calendar, then the next week
    await page.keyboard.press('Tab');
    await expect(week(page).getByRole('button')).toBeFocused();
    await page.goBack();
    await expect(card(page, 'thu').first()).toBeVisible();
    await expect(week(page)).toHaveText(/This week/);
  });
});
