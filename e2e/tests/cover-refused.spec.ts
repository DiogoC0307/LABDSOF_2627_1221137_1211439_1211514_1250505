import { expect, test, type Locator, type Page } from '@playwright/test';
import { animationsDone, axe } from './axe';
import { cut, small, widestLetters } from './layout-checks';
import { bell, item, list, openWithNotifications } from './made-up-notifications';

/**
 * A cover that the rules no longer let someone take (SCRUM-204, the app's part), with the API's answers made up: first
 * "Check pending", then every sentence that the API has for a rule, which is the longest text that can come. And the same for a
 * swap that the supervisor approves, where both members are checked (SCRUM-229).
 */

const PENDING = 'Check pending';
const EVERY_RULE = [
  'Not on the active roster.',
  'No valid TAS on the day of the shift.',
  'No valid driving licence of the class this vehicle needs on the day of the shift.',
  'Already on another shift then.',
  'Unavailable then.',
  'Not enough rest between this shift and another one.',
  'Past the active-roster age limit.',
  'Over the weekly hours limit with this shift.',
  'On a night shift the night before or after.',
  'Shift too long for a volunteer.',
].join(' ');

/** Refuses each Accept or Approve with the next message; what else is asked is answered as before. */
async function refuseWith(page: Page, messages: string[]): Promise<void> {
  await page.route(/\/api\/v1\/cover-requests\/[^/]+\/(accept|approve)$/, (route) => {
    const message = messages.shift();
    const refusalDetail = message === PENDING ? { code: 'check_pending' } : { code: 'rules', rules: RULES };
    return route.fulfill({ status: 409, json: { status: 409, error: 'Conflict', message, refusalDetail } });
  });
}

const RULES = ['RN01', 'RN02', 'RN03', 'RN05', 'RN06', 'RN07', 'RN08', 'RN12', 'RN13', 'RN14'];

const answer = (row: Locator, name: string) => row.getByRole('button', { name, exact: true });

/** At each width the reason can be read whole and the buttons touched, also with the text at 200% and the widest letters. */
async function fitsAt(widths: number[], page: Page, title: string): Promise<void> {
  for (const letters of ['the font of the machine', 'the widest letters']) {
    if (letters === 'the widest letters') {
      await widestLetters(page);
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: 740 });
      const reason = item(page, title).getByRole('status');
      await expect(reason).toContainText(EVERY_RULE);
      for (const text of ['100%', '200%']) {
        const where = `${width} px, ${text}, ${letters}`;
        await page.evaluate((size) => (document.documentElement.style.fontSize = size), text);
        await animationsDone(page);
        expect(await cut(page, '.cdk-focus-trap-anchor, .mat-ripple', '.panel'), `${where}: cut`).toEqual([]);
        expect(await small(page, '.panel'), `${where}: under 44 px`).toEqual([]);
        expect(await reason.evaluate((note) => note.scrollHeight - note.clientHeight), `${where}: lines hidden`).toBeLessThanOrEqual(0);
      }
      await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    }
  }
}

// The phone and the computer have a bell each
for (const widths of [[360, 320], [1280]]) {
  test(`TC-SCRUM-204-17 the member hears why they can't take it, with the keyboard, and nothing is cut, at ${widths.join(' and ')} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: widths[0], height: 740 });
    await openWithNotifications(page, 'Synthetic Member');
    await refuseWith(page, [PENDING, EVERY_RULE]);
    await bell(page).click();
    const row = item(page, 'Can you cover a shift?');
    // A screen reader only says what changes in a part that was already there
    const said = await row.getByRole('status').elementHandle();

    await answer(row, 'Yes, I can').press('Enter');
    await expect(row.getByRole('status')).toHaveText('Escala is checking your shifts again. Try again in a moment.');
    await expect(answer(row, 'Yes, I can')).toBeEnabled();

    await answer(row, 'Yes, I can').press('Enter');
    await expect(row.getByRole('status')).toHaveText(`You can't take it. ${EVERY_RULE}`);
    expect(await said!.evaluate((note) => note.isConnected && note.textContent)).toBe(`You can't take it. ${EVERY_RULE}`);
    // The button pressed is gone: the focus is on its notification
    await expect(row.getByRole('button')).toHaveCount(1);
    await expect(row.getByRole('button')).toBeFocused();
    expect(await axe(page, 'Refused, member')).toEqual([]);
    await fitsAt(widths, page, 'Can you cover a shift?');
  });

  test(`TC-SCRUM-204-18 the supervisor hears why it can't be approved, with the keyboard, and can still reject it, at ${widths.join(' and ')} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: widths[0], height: 740 });
    const sent = await openWithNotifications(page, 'Synthetic Supervisor');
    await refuseWith(page, [PENDING, EVERY_RULE]);
    await bell(page).click();
    const row = item(page, 'Approve cover?');
    const said = await row.getByRole('status').elementHandle();

    await answer(row, 'Approve').press('Enter');
    await expect(row.getByRole('status')).toHaveText("Escala is checking this member's shifts again. Try again in a moment.");
    await expect(answer(row, 'Reject')).toBeEnabled();

    await answer(row, 'Approve').press('Enter');
    await expect(row.getByRole('status')).toHaveText(`Can't be approved. ${EVERY_RULE}`);
    expect(await said!.evaluate((note) => note.isConnected && note.textContent)).toBe(`Can't be approved. ${EVERY_RULE}`);
    await expect(answer(row, 'Approve')).toHaveCount(0);
    await expect(row.getByRole('button').first()).toBeFocused();
    expect(await axe(page, 'Refused, supervisor')).toEqual([]);
    await fitsAt(widths, page, 'Approve cover?');

    await answer(row, 'Reject').click();
    await row.getByLabel('Reason (required)').fill('Not enough rest.');
    await answer(row, 'Reject').click();
    await expect(row.getByRole('status')).toHaveText('Rejected.');
    expect(sent.at(-1)).toBe('POST cover-requests/cover-2/reject {"reason":"Not enough rest.","memberId":"m-tiago-vaz"}');
  });

  test(`TC-SCRUM-229-09 the supervisor hears that both members of a swap are being checked, then who can't and why, at ${widths.join(' and ')} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: widths[0], height: 740 });
    const sent = await openWithNotifications(page, 'Synthetic Supervisor');
    const refusal = `This swap can't be approved. Duarte Matos: ${EVERY_RULE} Bruno Lopes: ${EVERY_RULE}`;
    const members = ['Duarte Matos', 'Bruno Lopes'].map((memberName) => ({ memberName, rules: RULES }));
    const answers: object[] = [
      { message: PENDING, refusalDetail: { code: 'check_pending' } },
      {
        message: refusal,
        errors: [{ field: 'id', code: 'not_eligible' }],
        refusalDetail: { code: 'members_refused', members },
      },
    ];
    await page.route('**/api/v1/swaps/swap-2/approve', (route) =>
      route.fulfill({ status: 409, json: { status: 409, error: 'Conflict', ...answers.shift() } }),
    );
    await bell(page).click();
    const row = item(page, 'Approve swap?');
    const said = await row.getByRole('status').elementHandle();

    await answer(row, 'Approve').press('Enter');
    await expect(row.getByRole('status')).toHaveText('Escala is checking both members again. Try again in a moment.');
    // The same press works again: nobody has to look for the button
    await expect(answer(row, 'Approve')).toBeFocused();
    await expect(answer(row, 'Approve')).toBeEnabled();
    await expect(answer(row, 'Reject')).toBeEnabled();
    expect(await axe(page, 'Both checked again, supervisor')).toEqual([]);

    await page.keyboard.press('Enter');
    await expect(row.getByRole('status')).toHaveText(refusal);
    expect(await said!.evaluate((note) => note.isConnected && note.textContent)).toBe(refusal);
    await expect(answer(row, 'Approve')).toHaveCount(0);
    await expect(row.getByRole('button').first()).toBeFocused();
    expect(await axe(page, 'Swap refused, supervisor')).toEqual([]);
    await fitsAt(widths, page, 'Approve swap?');

    await answer(row, 'Reject').click();
    await row.getByLabel('Reason (required)').fill('Over the weekly hours.');
    await answer(row, 'Reject').click();
    await expect(row.getByRole('status')).toHaveText('Rejected.');
    expect(sent.at(-1)).toBe('POST swaps/swap-2/reject {"reason":"Over the weekly hours."}');
  });
}
