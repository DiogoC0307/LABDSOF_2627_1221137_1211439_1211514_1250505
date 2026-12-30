import { expect, test, type Page } from '@playwright/test';
import { animationsDone, axe, dialogReady } from './axe';
import { cut, small } from './layout-checks';
import { bell, item, openWithNotifications, type MadeUpNotification } from './made-up-notifications';

/**
 * The member who asked for a swap, which the colleague accepted and the rules refused (SCRUM-219): they read that it can't be
 * done, not that the colleague declined, and ask someone else from there.
 */
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Swap a shift' });
const NOTE = "This swap can't be done: one of you can't take the other's shift.";
const TOLD: MadeUpNotification = {
  id: 'refused',
  type: 'SWAP_DECLINED',
  swapRequestId: 'swap-1',
  role: 'CREW_MEMBER',
  counterpartRole: 'CREW_MEMBER',
  startsAt: '2026-12-26T08:00:00Z',
  endsAt: '2026-12-26T20:00:00Z',
  previousStartsAt: '2026-12-27T08:00:00Z',
  previousEndsAt: '2026-12-27T20:00:00Z',
  note: NOTE,
  createdAt: '2026-12-24T09:50:00Z',
  read: false,
};

/** That swap as the API gives it to the member who asked: Saturday for Filipe's Sunday, still pending. */
async function refusedSwap(page: Page): Promise<void> {
  const requesterId = await page.evaluate(() => (JSON.parse(localStorage.getItem('escala.session')!) as { memberId: string }).memberId);
  await page.route('**/api/v1/swaps/swap-1', (route) =>
    route.fulfill({
      json: {
        id: 'swap-1',
        status: 'PENDING',
        requesterId,
        requesterName: 'Synthetic Member',
        requesterRole: 'CREW_MEMBER',
        requesterStartsAt: TOLD['startsAt'],
        requesterEndsAt: TOLD['endsAt'],
        requesterSlotId: 'sat-3',
        colleagueId: 'm-filipe',
        colleagueName: 'Filipe Simões',
        colleagueRole: 'CREW_MEMBER',
        colleagueStartsAt: TOLD['previousStartsAt'],
        colleagueEndsAt: TOLD['previousEndsAt'],
        colleagueSlotId: 'sun-2',
        week: '2026-W52',
        refusal: "Your colleague can't take this shift.",
      },
    }),
  );
}

for (const size of [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 1280, height: 900 },
]) {
  test(`TC-SCRUM-219-10 who asked for a swap that the rules refused reads so, and asks someone else, at ${size.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const sent = await openWithNotifications(page, 'Synthetic Member', [TOLD]);
    await refusedSwap(page);
    const fits = async (where: string, root: string) => {
      await animationsDone(page);
      expect(await cut(page, '', root), `cut: ${where}`).toEqual([]);
      expect(await small(page, root), `small: ${where}`).toEqual([]);
      expect(await axe(page, where)).toEqual([]);
    };

    await bell(page).press('Enter');
    const told = item(page, "Swap can't be done");
    await expect(told).toContainText('Yours: Crew member, Sat 26 Dec, 08:00 – 20:00. Theirs: Crew member, Sun 27 Dec, 08:00 – 20:00.');
    await expect(told).toContainText(NOTE);
    await expect(told).not.toContainText(/declined/i);
    await fits('the list', '.panel');

    await told.getByRole('button').first().press('Enter');
    await expect(dialog(page).getByRole('status')).toHaveText("This swap can't be done. Your colleague can't take this shift.");
    await fits('the swap', 'mat-dialog-container');

    await dialogReady(page);
    await dialog(page).getByRole('button', { name: 'Ask someone else' }).press('Enter');
    await expect(dialog(page)).toContainText('You give: Crew member, Sat 26 Dec, 08:00 – 20:00.');
    await expect(dialog(page).getByRole('heading', { name: 'Swap a shift' })).toBeFocused();
    // Not Filipe's Sunday again: that swap is still pending, and the API does not let it be asked twice
    await expect(dialog(page).getByRole('button', { name: /^Ask / })).toHaveText([/Inês Moreira/, /Sofia Lemos/]);
    await fits('who else to ask', 'mat-dialog-container');

    await dialog(page).getByRole('button', { name: /^Ask Inês Moreira/ }).press('Enter');
    await expect(dialog(page).getByRole('status')).toContainText('Asked Inês Moreira.');
    expect(sent.filter((each) => each.startsWith('POST swaps'))).toEqual([
      'POST swaps {"requesterSlotId":"sat-3","colleagueSlotId":"thu-night-2"}',
    ]);
  });

  test(`TC-SCRUM-219-14 the old notification of that swap, once the shift is someone else's, says so and not "Try again", at ${size.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await openWithNotifications(page, 'Synthetic Member', [TOLD]);
    await refusedSwap(page);
    await page.route('**/api/v1/swaps/options?*', (route) => route.fulfill({ status: 404 }));

    await bell(page).press('Enter');
    await item(page, "Swap can't be done").getByRole('button').first().press('Enter');
    await dialogReady(page);
    await dialog(page).getByRole('button', { name: 'Ask someone else' }).press('Enter');
    await expect(dialog(page).getByRole('alert')).toHaveText('You are no longer on this shift.');
    await expect(dialog(page).getByRole('heading', { name: 'Swap a shift' })).toBeFocused();
    await expect(dialog(page).getByRole('button')).toHaveText(['Close']); // Trying again does not help
    await animationsDone(page);
    expect(await cut(page, '', 'mat-dialog-container')).toEqual([]);
    expect(await small(page, 'mat-dialog-container')).toEqual([]);
    expect(await axe(page, 'no longer on this shift')).toEqual([]);
  });
}
