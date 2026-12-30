import { expect, test, type Page } from '@playwright/test';
import { animationsDone, axeAtBothWidths } from './axe';
import { cut, small } from './layout-checks';
import { bell, item, list, openWithNotifications, type MadeUpNotification } from './made-up-notifications';
import { openWeek, WEEK } from './made-up-week';

/**
 * Two taps that misled (SCRUM-221), on the made-up week: "Yes, I can" for a shift that the member is on already, and "Discard
 * changes", which lost a week being prepared without asking.
 */
const SIZES = [
  { width: 360, height: 740 },
  { width: 1280, height: 900 },
];
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('alertdialog');
const shift = (page: Page, id: string) => page.locator(`[data-shift-id="${id}"]`).last();

/** Sunday's shift, which has a place that nobody is on. */
const SUNDAY = { shiftId: 'sun', role: 'CREW_CHIEF', startsAt: '2026-12-27T08:00:00Z', endsAt: '2026-12-27T20:00:00Z' };
const ASKED: MadeUpNotification = {
  id: 'cover',
  type: 'COVER_REQUESTED',
  coverRequestId: 'cover-1',
  ...SUNDAY,
  createdAt: '2026-12-24T09:00:00Z',
  read: false,
};
const PUT_THERE: MadeUpNotification = {
  id: 'added',
  type: 'ADDED_TO_SHIFT',
  ...SUNDAY,
  createdAt: '2026-12-24T09:30:00Z',
  read: false,
};

const tells = (page: Page, notifications: MadeUpNotification[]) =>
  page.route('**/api/v1/notifications', (route) =>
    route.fulfill({ json: notifications.map((each) => ({ week: '2026-W52', ...each })) }),
  );

/** The week from now on: the member is on that place, as the API gives it after their yes, or once it is published so. */
async function nowOnSunday(page: Page): Promise<void> {
  const week = await page.evaluate(async () => {
    const { memberId } = JSON.parse(localStorage.getItem('escala.session')!) as { memberId: string };
    const shifts = await (await fetch('/api/v1/piquetes?week=2026-W52')).json();
    Object.assign(shifts.find((each: { id: string }) => each.id === 'sun').slots[0], { memberId, memberName: 'Synthetic Member', status: 'FILLED' });
    return shifts;
  });
  await page.route('**/api/v1/piquetes?week=2026-W52', (route) => route.fulfill({ json: week }));
}

test('TC-SCRUM-221-14 with the keyboard on "Yes, I can" when the supervisor puts them there, the focus goes to the notification', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-24T10:00:00Z') });
  await openWithNotifications(page, 'Synthetic Member', [ASKED]);
  await bell(page).press('Enter');
  const yes = item(page, 'Can you cover a shift?').getByRole('button', { name: 'Yes, I can' });
  await yes.focus();
  await nowOnSunday(page);
  await tells(page, [PUT_THERE, ASKED]);
  await page.clock.runFor(31_000); // The app asks for the notifications every 30 seconds
  await expect(item(page, 'Can you cover a shift?').getByRole('status')).toHaveText('You are on this shift.');
  await expect(yes).toHaveCount(0);
  await expect(page.locator('[data-notification="cover"]')).toBeFocused();
});

for (const size of SIZES) {
  test(`TC-SCRUM-221-14 a request to cover says that the member is on that shift, also after a reload, at ${size.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await openWithNotifications(page, 'Synthetic Member', [ASKED]);
    const request = item(page, 'Can you cover a shift?');
    const answers = request.getByRole('button', { name: /^(Yes, I can|Not this time)$/ });
    const opensWith = async (words: string) => {
      await bell(page).click();
      await expect(request.getByRole('status')).toHaveText(words);
      await expect(answers).toHaveCount(words ? 0 : 2);
      await expect(list(page).getByText(words ? 'Earlier' : 'Need your answer', { exact: true })).toBeVisible();
    };

    await opensWith('');
    await button(page, 'Yes, I can').click();
    await expect(request.getByRole('status')).toHaveText('You are covering this shift.');

    await nowOnSunday(page);
    await page.reload();
    await opensWith('You are covering this shift.');

    await tells(page, [PUT_THERE, ASKED]);
    await page.reload();
    await opensWith('You are on this shift.');
    expect(await cut(page, '.cdk-focus-trap-anchor, .mat-ripple', '.panel')).toEqual([]);
    expect(await axeAtBothWidths(page, 'on the shift already')).toEqual([]);
  });

  test(`TC-SCRUM-221-15 "Discard changes" asks first, with the keyboard only, and the focus is never lost, at ${size.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await openWeek(page, 'Synthetic Supervisor', { later: { '2026-W53': WEEK.map((each) => ({ ...each, date: aWeekLater(each.date) })) } });
    const deleted: string[] = [];
    page.on('request', (each) => each.method() === 'DELETE' && deleted.push(each.url().split('/').at(-1)!));
    const discard = page.locator('.week-actions button').filter({ hasText: /^\s*Discard( changes)?\s*$/ });
    const keep = button(page, 'Keep editing');
    const asks = async () => {
      await discard.press('Enter');
      await expect(dialog(page).getByRole('heading')).toHaveText('Discard 2 changes?');
      await expect(keep).toBeFocused();
    };

    // This week, which has "Edit schedule" in its place, and one that is always edited, where the focus goes to the week
    for (const [week, next] of [['2026-W52', button(page, 'Edit schedule')], ['2026-W53', page.locator('.week-grid')]] as const) {
      if (week === '2026-W52') {
        await button(page, 'Edit schedule').click();
      } else {
        await button(page, 'Next week').click();
      }
      for (const id of ['sat', 'sun']) {
        await shift(page, id).click();
        await button(page, 'Edit times and places').click();
        await page.locator('app-shift-panel').getByRole('button', { name: 'Crew chief', exact: true }).click(); // None needed
        await button(page, 'Close shift details').click();
        await expect(shift(page, id)).toBeFocused();
      }
      await expect(page.locator('.week-status')).toHaveText('2 changes not published');

      await asks();
      await page.keyboard.press('Enter');
      await expect(dialog(page)).toHaveCount(0);
      await expect(discard).toBeFocused();
      await asks();
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
      await expect(discard).toBeFocused();
      await expect(page.locator('.week-status')).toHaveText('2 changes not published');
      expect(deleted).not.toContain(week);

      await asks();
      if (week === '2026-W52') {
        await animationsDone(page); // It has the focus a moment before it is as large as it gets
        expect(await cut(page, '.mat-ripple', 'mat-dialog-container')).toEqual([]);
        expect(await small(page, 'mat-dialog-container')).toEqual([]);
        expect(await axeAtBothWidths(page, 'the question')).toEqual([]);
      }
      await page.keyboard.press('Tab');
      await expect(dialog(page).getByRole('button', { name: 'Discard', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog(page)).toHaveCount(0);
      await expect(next).toBeFocused();
      await expect(page.locator('.week-status')).toHaveText('Published');
      await expect.poll(() => deleted).toContain(week);
    }
  });
}

function aWeekLater(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
}
