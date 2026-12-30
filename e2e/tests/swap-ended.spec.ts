import { expect, test, type Page } from '@playwright/test';
import { animationsDone, axe, dialogReady } from './axe';
import { cut, small } from './layout-checks';
import { bell, item, list, openWithNotifications, type MadeUpNotification } from './made-up-notifications';

/**
 * A swap that ended because a published week changed one of its two shifts (SCRUM-206, the app's part), with the API's answers
 * made up: nobody reads that it was rejected, and who asked can ask someone else for their shift as it is now.
 */
const CHANGED = "This swap can't be done. One of the two shifts changed.";
// The member's Saturday was until 16:00 when they asked; in the made-up week it is until 20:00
const SHIFTS = {
  role: 'CREW_MEMBER',
  counterpartRole: 'CREW_MEMBER',
  startsAt: '2026-12-26T08:00:00Z',
  endsAt: '2026-12-26T16:00:00Z',
  previousStartsAt: '2026-12-27T08:00:00Z',
  previousEndsAt: '2026-12-27T20:00:00Z',
};
const TOLD: MadeUpNotification = {
  id: 'ended',
  type: 'SWAP_REJECTED',
  reason: 'SHIFT_CHANGED',
  note: 'One of the two shifts changed, so the swap did not go ahead.',
  swapRequestId: 'swap-1',
  ...SHIFTS,
  createdAt: '2026-12-24T09:50:00Z',
  read: false,
};
const asked = (type: 'SWAP_REQUESTED' | 'SWAP_APPROVAL_REQUESTED'): MadeUpNotification => ({
  id: 'asked',
  type,
  swapRequestId: 'swap-1',
  ...SHIFTS,
  createdAt: '2026-12-24T09:00:00Z',
  read: false,
});

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Swap a shift' });

/** That swap as GET /api/v1/swaps/{id} answers it, between the two members given. */
async function endedSwap(page: Page, people: { requesterName: string; colleagueName: string }): Promise<void> {
  const me = await page.evaluate(() => (JSON.parse(localStorage.getItem('escala.session')!) as { memberId: string }).memberId);
  const idOf = (name: string) => (name === 'Synthetic Member' ? me : `m-${name}`);
  await page.route('**/api/v1/swaps/swap-1', (route) =>
    route.fulfill({
      json: {
        id: 'swap-1',
        status: 'REJECTED',
        shiftChanged: true,
        rejectionReason: TOLD['note'],
        ...people,
        requesterId: idOf(people.requesterName),
        requesterRole: 'CREW_MEMBER',
        requesterStartsAt: SHIFTS.startsAt,
        requesterEndsAt: SHIFTS.endsAt,
        requesterSlotId: 'sat-3',
        colleagueId: idOf(people.colleagueName),
        colleagueRole: 'CREW_MEMBER',
        colleagueStartsAt: SHIFTS.previousStartsAt,
        colleagueEndsAt: SHIFTS.previousEndsAt,
        colleagueSlotId: 'sun-2',
        week: '2026-W52',
      },
    }),
  );
}

async function fits(page: Page, where: string, root: string): Promise<void> {
  await animationsDone(page);
  expect(await cut(page, '', root), `cut: ${where}`).toEqual([]);
  expect(await small(page, root), `small: ${where}`).toEqual([]);
  expect(await axe(page, where)).toEqual([]);
}

/** With the capital letter: the sentence under a request has the same words. */
const TITLE = /Swap can't be done/;

/** In the list, what the two members and the supervisor are told. */
async function isTold(page: Page): Promise<void> {
  await expect(item(page, TITLE)).toContainText(
    'Crew member, Sat 26 Dec, 08:00 – 16:00 and Crew member, Sun 27 Dec, 08:00 – 20:00. ' +
      'One of the two shifts changed, so the swap did not go ahead.',
  );
  await expect(list(page)).not.toContainText(/rejected|decided/i);
}

for (const size of [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 1280, height: 900 },
]) {
  test(`TC-SCRUM-206-15 who asked for the swap reads that a shift changed, and asks someone else, at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    const sent = await openWithNotifications(page, 'Synthetic Member', [TOLD]);
    await endedSwap(page, { requesterName: 'Synthetic Member', colleagueName: 'Filipe Simões' });
    await bell(page).press('Enter');
    await isTold(page);
    await fits(page, 'the list', '.panel');

    await item(page, TITLE).getByRole('button').first().press('Enter');
    await expect(dialog(page).getByRole('status')).toHaveText(CHANGED);
    const someoneElse = dialog(page).getByRole('button', { name: 'Ask someone else' });
    await expect(someoneElse).toBeVisible();
    await fits(page, 'the swap', 'mat-dialog-container');

    await dialogReady(page);
    await someoneElse.press('Enter');
    await expect(dialog(page)).toContainText('You give: Crew member, Sat 26 Dec, 08:00 – 20:00.');
    await expect(dialog(page).getByRole('heading', { name: 'Swap a shift' })).toBeFocused();
    await expect(someoneElse).toHaveCount(0);
    await fits(page, 'who else to ask', 'mat-dialog-container');

    await dialog(page).getByRole('button', { name: /^Ask Inês Moreira/ }).press('Enter');
    await expect(dialog(page).getByRole('status')).toContainText('Asked Inês Moreira.');
    expect(sent.filter((each) => each.startsWith('POST swaps'))).toEqual([
      'POST swaps {"requesterSlotId":"sat-3","colleagueSlotId":"thu-night-2"}',
    ]);
  });

  test(`TC-SCRUM-206-16 the colleague reads it under what they were asked, and has nothing to answer, at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await openWithNotifications(page, 'Synthetic Member', [TOLD, asked('SWAP_REQUESTED')]);
    await endedSwap(page, { requesterName: 'Filipe Simões', colleagueName: 'Synthetic Member' });
    await bell(page).press('Enter');
    await isTold(page);
    const request = item(page, 'Swap with Filipe Simões?');
    await expect(request.getByRole('status')).toHaveText(CHANGED);
    await expect(request.getByRole('button')).toHaveCount(1); // The notification itself
    await fits(page, 'the list', '.panel');

    await request.getByRole('button').first().press('Enter');
    await expect(dialog(page).getByRole('status')).toHaveText(CHANGED);
    await expect(dialog(page).getByRole('button')).toHaveText(['Close']);
    await fits(page, 'the swap', 'mat-dialog-container');
  });

  test(`TC-SCRUM-206-17 the supervisor reads it under the approval, and has nothing to decide, at ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await openWithNotifications(page, 'Synthetic Supervisor', [TOLD, asked('SWAP_APPROVAL_REQUESTED')]);
    await endedSwap(page, { requesterName: 'Bruno Lopes', colleagueName: 'Filipe Simões' });
    await bell(page).press('Enter');
    await isTold(page);
    const approval = item(page, 'Approve swap?');
    await expect(approval.getByRole('status')).toHaveText(CHANGED);
    await expect(approval.getByRole('button')).toHaveCount(1); // The notification itself
    await fits(page, 'the list', '.panel');
  });
}
