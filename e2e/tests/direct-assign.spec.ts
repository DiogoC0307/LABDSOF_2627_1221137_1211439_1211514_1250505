import { expect, test, type Page } from '@playwright/test';
import { animationsDone, axe, dialogReady } from './axe';
import { cut } from './layout-checks';
import { bell, item, openWithNotifications, type MadeUpNotification } from './made-up-notifications';

/**
 * "Assign directly" (SCRUM-86) says what went wrong where the supervisor is looking (SCRUM-230), with the API's answers made
 * up: among nineteen people the list is longer than the screen. Synthetic data only, and nothing is saved.
 */
const NOBODY_CAN: MadeUpNotification = {
  id: 'nobody',
  type: 'COVER_ESCALATED',
  reason: 'NO_CANDIDATES',
  coverRequestId: 'cover-9',
  role: 'DRIVER',
  startsAt: '2026-12-26T08:00:00Z',
  endsAt: '2026-12-26T20:00:00Z',
  createdAt: '2026-12-24T09:55:00Z',
  read: false,
};
const PEOPLE = Array.from({ length: 19 }, (_, index) => ({
  memberId: `m-${index}`,
  memberName: `Synthetic Driver ${index + 1}`,
  checkId: `check-${index}`,
  result: index < 3 ? 'ELIGIBLE' : 'INELIGIBLE',
  rules: index < 3 ? [] : ['RN03', 'RN06'],
}));

async function openDialog(page: Page) {
  await openWithNotifications(page, 'Synthetic Supervisor', [NOBODY_CAN]);
  await page.route('**/api/v1/cover-requests/cover-9', (route) => route.fulfill({ json: { id: 'cover-9', status: 'OPEN' } }));
  await page.route('**/api/v1/cover-requests/cover-9/direct-checks', (route) =>
    route.fulfill({ json: { status: 'DONE', candidates: PEOPLE } }),
  );
  await page.route('**/api/v1/cover-requests/cover-9/assign', (route) => route.fulfill({ status: 503 }));
  await bell(page).click();
  await item(page, 'Nobody can cover').getByRole('button', { name: 'Assign directly' }).click();
  await dialogReady(page);
  await animationsDone(page);
  return page.getByRole('dialog', { name: 'Assign directly' });
}

for (const size of [{ width: 320, height: 640 }, { width: 360, height: 740 }, { width: 1280, height: 900 }]) {
  test(`TC-SCRUM-230-11 at ${size.width} px, what is missing and "Could not assign" are seen as soon as "Assign" is pressed`, async ({ page }) => {
    await page.setViewportSize(size);
    const dialog = await openDialog(page);
    const assign = dialog.getByRole('button', { name: 'Assign', exact: true });
    const reason = dialog.getByRole('textbox', { name: 'Reason' });

    // From the end of the list, where the reason is written
    await reason.fill('Synthetic test');
    await assign.click();
    await expect(dialog.getByText('Choose a member.')).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole('radio').first()).toBeFocused();
    await expect(dialog.getByRole('radio').first()).toBeInViewport({ ratio: 1 });

    await dialog.getByRole('radio').first().check();
    await reason.fill('');
    await dialog.getByRole('radio').first().scrollIntoViewIfNeeded();
    await assign.click();
    await expect(dialog.getByText('Write a reason.')).toBeInViewport({ ratio: 1 });
    await expect(reason).toBeFocused();

    // From the top, where the member is chosen
    await reason.fill('Synthetic test');
    await dialog.getByRole('radio').first().scrollIntoViewIfNeeded();
    await assign.click();
    const failed = dialog.getByText('Could not assign. Escala is not answering. Try again in a moment.');
    await expect(failed).toBeInViewport({ ratio: 1 });
    expect(await cut(page, '.cdk-focus-trap-anchor, .mat-ripple', 'mat-dialog-container')).toEqual([]);
    expect(await axe(page, 'Could not assign')).toEqual([]);
  });
}
