import { expect, test, type Page } from '@playwright/test';
import { animationsDone, axe } from './axe';
import { cut, small, widestLetters } from './layout-checks';
import { SUPERVISOR_TOLD, bell, item, list, openWithNotifications } from './made-up-notifications';

/**
 * The notifications and the swap dialog, made for the phone (SCRUM-184), on made-up notifications: see
 * made-up-notifications.ts. In a browser, because jsdom has no layout and no history to go back in.
 */

const PHONE = { width: 360, height: 740 };
const PANEL = '.panel';
const DIALOG = 'mat-dialog-container';

const question = (page: Page) => page.getByRole('alertdialog', { name: "Tell them you can't come?" });
const swapDialog = (page: Page) => page.getByRole('dialog', { name: 'Swap a shift' });
const button = (page: Page, text: string | RegExp, name: string) => item(page, text).getByRole('button', { name, exact: true });

/** Nothing of the list or the dialog is cut off, out of the screen or too small to touch. */
async function fits(page: Page, root: string, where: string): Promise<void> {
  await animationsDone(page);
  expect(await cut(page, '.cdk-focus-trap-anchor, .mat-mdc-dialog-component-host, .mat-ripple', root), `${where}: cut`).toEqual([]);
  expect(await small(page, root), `${where}: under 44 px`).toEqual([]);
}

test.describe('Notifications on a phone (SCRUM-184)', () => {
  test('TC-SCRUM-184-04 those that need an answer come first, each with its two answers side by side, and the others under "Earlier"', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const sent = await openWithNotifications(page, 'Synthetic Member');
    await bell(page).click();

    const toAnswer = page.getByRole('list', { name: 'Need your answer' }).getByRole('listitem');
    const earlier = page.getByRole('list', { name: 'Earlier' }).getByRole('listitem');
    await expect(toAnswer).toHaveCount(3);
    await expect(earlier).toHaveCount(2);
    await expect(earlier.first()).toContainText('Schedule published'); // The newest of all
    for (const letters of ['the font of the machine', 'the widest letters']) {
      if (letters === 'the widest letters') {
        await widestLetters(page);
      }
      for (const [text, yes, no] of [
        ['Can you cover a shift?', 'Yes, I can', 'Not this time'],
        ['Confirm your shift', "I'm coming", "I can't come"],
        ['Swap with Filipe Simões?', 'Accept', 'Decline'],
      ]) {
        const [left, right] = [await button(page, text, yes).boundingBox(), await button(page, text, no).boundingBox()];
        expect(right!.y, `${text} With ${letters}`).toBe(left!.y);
        expect(right!.x, text).toBeGreaterThan(left!.x + left!.width);
      }
    }

    await button(page, 'Can you cover a shift?', 'Not this time').click();
    await expect(item(page, 'Can you cover a shift?').getByRole('status')).toHaveText(
      'You can still say yes until someone else does.',
    );
    await button(page, 'Confirm your shift', "I'm coming").click();
    await expect(item(page, 'Confirm your shift').getByRole('status')).toHaveText("Thanks, you're coming.");
    await button(page, 'Swap with Filipe Simões?', 'Decline').click();
    await expect(item(page, 'Swap with Filipe Simões?').getByRole('status')).toHaveText('You declined this swap.');
    expect(sent.filter((each) => !each.startsWith('POST notifications'))).toEqual(['sat-3 COMING', 'POST swaps/swap-1/decline']);

    // Loaded again, they no longer come first, and the request to cover can still be accepted
    await page.reload();
    await bell(page).click();
    await button(page, 'Can you cover a shift?', 'Yes, I can').click();
    await expect(item(page, 'Can you cover a shift?').getByRole('status')).toHaveText('You are covering this shift.');
    expect(sent.at(-1)).toBe('POST cover-requests/cover-1/accept');
  });

  test('TC-SCRUM-184-04 the list is the whole screen, and the phone\'s Back closes it, not the page', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openWithNotifications(page, 'Synthetic Member');
    const address = page.url();
    const entries = () => page.evaluate(() => history.length);
    const before = await entries();

    await bell(page).click();
    const box = await list(page).boundingBox();
    expect(box).toEqual({ x: 0, y: 0, ...PHONE });
    // The page behind does not move
    const behind = await page.evaluate(() => scrollY);
    await list(page).locator('.notification-list').hover();
    await page.mouse.wheel(0, 3000);
    await page.mouse.wheel(0, 3000);
    expect(await page.evaluate(() => scrollY)).toBe(behind);

    await page.goBack();
    await expect(list(page)).toBeHidden();
    expect(page.url()).toBe(address);
    await expect(page.locator('app-shift-card').first()).toBeVisible();
    await expect(bell(page)).toBeFocused();

    // Over the list, Back closes the question and sends nothing; the next Back closes the list
    await bell(page).click();
    await button(page, 'Confirm your shift', "I can't come").click();
    await expect(question(page)).toBeVisible();
    const presence: string[] = [];
    page.on('request', (request) => request.url().includes('/presence') && presence.push(request.url()));
    await page.goBack();
    await expect(question(page)).toBeHidden();
    await expect(list(page)).toBeVisible();
    expect(presence).toEqual([]);
    await page.goBack();
    await expect(list(page)).toBeHidden();
    await expect(page.locator('app-shift-card').first()).toBeVisible();

    // Closed with its arrow or with Escape, it leaves no step of its own: Back leaves the page at once
    await page.getByRole('link', { name: "When I can't" }).click();
    await expect(page.getByRole('heading', { name: "When I can't" })).toBeVisible();
    for (const close of ['arrow', 'Escape'] as const) {
      await bell(page).click();
      await expect(list(page)).toBeVisible();
      await (close === 'arrow'
        ? page.getByRole('button', { name: 'Close notifications' }).click()
        : page.keyboard.press('Escape'));
      await expect(list(page)).toBeHidden();
    }
    await page.goBack();
    await expect(page.locator('app-shift-card').first()).toBeVisible();
    expect(await entries()).toBeLessThanOrEqual(before + 2); // The page left, and the last list
  });

  test('TC-SCRUM-184-05 at 320 px nothing of the list, the question and the swap is cut off, at 200% text too', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openWithNotifications(page, 'Synthetic Member');
    for (const text of ['100%', '200%', '100%, widest letters', '200%, widest letters']) {
      if (text === '100%, widest letters') {
        await widestLetters(page);
      }
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), text.slice(0, 4));
      await bell(page).click();
      await expect(item(page, 'Swap with Filipe Simões?')).toBeVisible();
      await fits(page, PANEL, `List, ${text}`);
      await button(page, 'Confirm your shift', "I can't come").click();
      await expect(question(page)).toBeVisible();
      await fits(page, DIALOG, `Question, ${text}`);
      await page.getByRole('button', { name: 'Keep my shift' }).click();
      await expect(question(page)).toBeHidden();
      await item(page, 'Swap with Filipe Simões?').getByRole('button').first().click();
      await expect(swapDialog(page).getByText('Theirs (Filipe Simões)')).toBeVisible();
      await fits(page, DIALOG, `Swap, ${text}`);
      await swapDialog(page).getByRole('button', { name: 'Close' }).click();
      await expect(swapDialog(page)).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(list(page)).toBeHidden();
    }
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    await page.locator('[data-shift-id="sat"]').last().click();
    await page.getByRole('button', { name: 'Ask to swap' }).click();
    const colleagues = swapDialog(page).getByRole('button', { name: /^Ask / });
    await expect(colleagues).toHaveCount(3);
    await fits(page, DIALOG, 'Colleagues');
    // Each colleague under the last one, with all of their text inside
    const boxes = await colleagues.evaluateAll((all) =>
      all.map((each) => ({ ...each.getBoundingClientRect().toJSON(), over: each.scrollHeight - each.clientHeight })),
    );
    boxes.forEach((box, n) => {
      expect(box.over).toBeLessThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(n ? boxes[n - 1].bottom : 0);
    });
  });

  test('TC-SCRUM-184-04 at 10:00, whether to come is asked until the shift ends, and a cover or a swap only until it starts', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const toConfirm = { type: 'SHIFT_CONFIRMATION_REQUESTED', createdAt: '2026-12-23T08:00:00Z', read: false };
    const started = {
      role: 'DRIVER',
      startsAt: '2026-12-24T08:00:00Z',
      endsAt: '2026-12-24T20:00:00Z',
      previousStartsAt: '2026-12-26T08:00:00Z',
      previousEndsAt: '2026-12-26T20:00:00Z',
      createdAt: '2026-12-23T07:00:00Z',
      read: false,
    };
    await openWithNotifications(page, 'Synthetic Member', [
      { ...toConfirm, id: 'ended', slotId: 'early-0', startsAt: '2026-12-24T00:00:00Z', endsAt: '2026-12-24T08:00:00Z' },
      { ...toConfirm, id: 'on', slotId: 'thu-2', startsAt: '2026-12-24T08:00:00Z', endsAt: '2026-12-24T20:00:00Z' },
      { ...started, id: 'cover', type: 'COVER_REQUESTED', coverRequestId: 'cover-1' },
      { ...started, id: 'swap', type: 'SWAP_REQUESTED', swapRequestId: 'swap-1', counterpartRole: 'DRIVER' },
    ]);
    await bell(page).click();
    for (const note of ['The shift has ended.', 'The shift has started.', 'One of these shifts has started.']) {
      await expect(item(page, note)).toHaveCount(1);
      await expect(item(page, note).locator('.cover button')).toHaveCount(0);
    }
    await expect(list(page).getByRole('button', { name: "I'm coming" })).toHaveCount(1);
    await expect(list(page).locator('.group-label')).toHaveText(['Need your answer', 'Earlier']);
    await fits(page, PANEL, 'Shifts that have started or ended');
    expect(await axe(page, 'Shifts that have started or ended')).toEqual([]);
  });

  for (const size of [PHONE, { width: 1280, height: 900 }]) {
    test(`TC-SCRUM-84-01 extra hours are under "Earlier" with no answers, and open their page with the list closed, at ${size.width} px`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await page.route('**/api/v1/extra-hours', (route) => route.fulfill({ json: [] }));
      await page.route('**/api/v1/extra-hours/reviews', (route) => route.fulfill({ json: { toDecide: [], decided: [] } }));
      await openWithNotifications(page, 'Synthetic Supervisor', SUPERVISOR_TOLD);
      const schedule = page.url();
      const entries = () => page.evaluate(() => history.length);
      const before = await entries();
      const title = page.getByRole('heading', { name: 'Extra hours', exact: true });

      await bell(page).click();
      await expect(page.getByRole('list', { name: 'Need your answer' }).getByRole('listitem')).toContainText(['Approve swap?']);
      await expect(page.getByRole('list', { name: 'Earlier' }).getByRole('listitem')).toContainText([
        'Extra hours to approve',
        'A member is covering often',
        'Extra hours contested',
      ]);
      await expect(page.getByRole('list', { name: 'Earlier' }).locator('.cover')).toHaveCount(0);
      await item(page, 'Extra hours to approve').getByRole('button').first().click();
      await expect(list(page)).toBeHidden();
      await expect(title).toBeVisible();
      // On a phone the list has a step of its own in the history: the page stays, and the step is not left behind
      await page.waitForTimeout(500);
      expect(new URL(page.url()).pathname).toBe('/extra-hours');
      await expect(title).toBeVisible();
      expect(await entries()).toBe(before + 1);

      // From that page itself the list only closes
      await bell(page).click();
      await item(page, 'Extra hours contested').getByRole('button').first().click();
      await expect(list(page)).toBeHidden();
      await page.waitForTimeout(500);
      await expect(title).toBeVisible();
      await page.goBack();
      await expect(page.locator('app-shift-card').first()).toBeVisible();
      expect(page.url()).toBe(schedule);
      await expect(list(page)).toBeHidden();
    });
  }

  test('TC-SCRUM-83-01 at 320 px the warning that a member covers often is read whole, at 200% text and with the widest letters', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openWithNotifications(page, 'Synthetic Supervisor', SUPERVISOR_TOLD);
    const warning = item(page, 'A member is covering often');
    for (const text of ['100%', '200%', '200%, widest letters']) {
      if (text === '200%, widest letters') {
        await widestLetters(page);
      }
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), text.slice(0, 4));
      await bell(page).click();
      await expect(warning.locator('.row-detail')).toHaveText(
        "Inês Moreira has covered 5 shifts in December, more than twice the corps' average (2). Consider asking other members.",
      );
      await expect(warning.locator('.cover')).toHaveCount(0);
      await fits(page, PANEL, `Warning, ${text}`);
      // No line of it is hidden either, in its row or in the list
      const hidden = await warning.locator('.row, .row-text, .row-title, .row-detail').evaluateAll((parts) =>
        parts.filter((part) => part.scrollHeight > part.clientHeight + 1 && getComputedStyle(part).overflowY !== 'visible').map((part) => part.className),
      );
      expect(hidden, text).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(list(page)).toBeHidden();
    }
    await bell(page).click();
    expect(await axe(page, 'What the supervisor is told')).toEqual([]);
  });

  test('TC-SCRUM-184-06 a swap is asked for, and accepted, in the dialog as before', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const sent = await openWithNotifications(page, 'Synthetic Member');
    await page.locator('[data-shift-id="sat"]').last().click();
    await page.getByRole('button', { name: 'Ask to swap' }).click();
    await swapDialog(page).getByRole('button', { name: 'Ask Inês Moreira Crew member, Thu 24 Dec, 20:00 – 08:00 (next day)' }).click();
    await expect(swapDialog(page)).toContainText("Asked Inês Moreira. They'll see both shifts in their notifications.");
    expect(sent).toEqual(['POST swaps {"requesterSlotId":"sat-3","colleagueSlotId":"thu-night-2"}']);
    await swapDialog(page).getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Close shift details' }).click();

    await bell(page).click();
    await item(page, 'Swap with Filipe Simões?').getByRole('button').first().click();
    await swapDialog(page).getByRole('button', { name: 'Accept' }).click();
    await expect(swapDialog(page).getByRole('status')).toHaveText('Done');
    await swapDialog(page).getByRole('button', { name: 'Close' }).click();
    // The list says it too, with no answer left
    await expect(item(page, 'Swap with Filipe Simões?').getByRole('status')).toHaveText('Swap done.');
    await expect(button(page, 'Swap with Filipe Simões?', 'Accept')).toHaveCount(0);
  });

  test('TC-SCRUM-184-07 "I can\'t come" in the list asks the same question as on the shift', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const sent = await openWithNotifications(page, 'Synthetic Member');
    await bell(page).click();
    const cannot = button(page, 'Confirm your shift', "I can't come");
    await cannot.click();
    await expect(question(page)).toContainText(
      "Saturday 26 December, 08:00 – 20:00. Your place opens now and Escala asks colleagues to cover. You can't undo this.",
    );
    await expect(page.getByRole('button', { name: 'Keep my shift' })).toBeFocused();
    await page.getByRole('button', { name: 'Keep my shift' }).click();
    await expect(cannot).toBeFocused();
    expect(sent).toEqual([]);

    await cannot.click();
    await question(page).getByRole('button', { name: "I can't come" }).click();
    await expect(item(page, 'Confirm your shift').getByRole('status')).toHaveText(
      "Thanks, you can't come. The supervisor was told, and Escala started looking for someone to cover it.",
    );
    expect(sent).toEqual(['POST notifications/presence/read', 'sat-3 CANNOT_COME']);
    // The button pressed is gone: the focus is on its notification, in the list
    await expect(item(page, 'Confirm your shift').getByRole('button').first()).toBeFocused();
  });

  for (const size of [PHONE, { width: 1280, height: 900 }]) {
    test(`TC-SCRUM-184-09 with the keyboard only, the focus stays in the list, and Escape goes back to the bell, at ${size.width} px`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openWithNotifications(page, 'Synthetic Member');
      await bell(page).focus();
      await page.keyboard.press('Enter');
      await expect(list(page).getByRole('heading', { name: 'Notifications' })).toBeFocused();
      for (let n = 0; n < 16; n++) {
        await page.keyboard.press('Tab');
        expect(await list(page).evaluate((panel) => panel.contains(document.activeElement)), `Tab ${n + 1}`).toBe(true);
      }
      // Opened again before the page is drawn, it shows
      const reopened = await page.evaluate(async () => {
        const shown = Array.from(document.querySelectorAll<HTMLElement>('.bell')).find((each) => each.offsetWidth > 0)!;
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
        shown.click();
        await new Promise((done) => setTimeout(done, 300));
        return document.querySelector('.panel') !== null;
      });
      expect(reopened).toBe(true);
      await page.keyboard.press('Escape');
      await expect(list(page)).toBeHidden();
      await expect(bell(page)).toBeFocused();
      await expect(bell(page)).toHaveAttribute('aria-expanded', 'false');
    });

    test(`TC-SCRUM-184-09 axe finds nothing serious in the notifications and the swap at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await openWithNotifications(page, 'Synthetic Member');
      const found: string[] = [];
      await bell(page).click();
      await expect(item(page, 'Swap with Filipe Simões?')).toBeVisible();
      found.push(...(await axe(page, 'List')));
      await fits(page, PANEL, 'List');
      await button(page, 'Can you cover a shift?', 'Not this time').click();
      await button(page, 'Confirm your shift', "I can't come").click();
      await expect(question(page)).toBeVisible();
      found.push(...(await axe(page, 'Question')));
      await question(page).getByRole('button', { name: "I can't come" }).click();
      await expect(question(page)).toBeHidden();
      found.push(...(await axe(page, 'Answered')));
      await item(page, 'Swap with Filipe Simões?').getByRole('button').first().click();
      await expect(swapDialog(page).getByText('Theirs (Filipe Simões)')).toBeVisible();
      found.push(...(await axe(page, 'Swap')));
      await swapDialog(page).getByRole('button', { name: 'Close' }).click();
      await expect(swapDialog(page)).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(list(page)).toBeHidden();
      expect(found).toEqual([]);
    });
  }

  test('TC-SCRUM-184-04 the supervisor approves or rejects first, and a rejection needs its reason', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const sent = await openWithNotifications(page, 'Synthetic Supervisor');
    await bell(page).click();
    const toAnswer = page.getByRole('list', { name: 'Need your answer' }).getByRole('listitem');
    await expect(toAnswer).toHaveCount(2);
    await expect(page.getByRole('list', { name: 'Earlier' }).getByRole('listitem')).toContainText(['A place is open']);

    await button(page, 'Approve swap?', 'Reject').click();
    await button(page, 'Approve swap?', 'Reject').click(); // With no reason
    await expect(item(page, 'Approve swap?').getByRole('alert')).toHaveText('Write a reason.');
    await fits(page, PANEL, 'Reason');
    expect(sent).toEqual([]);
    await item(page, 'Approve swap?').getByLabel('Reason (required)').fill('Both are needed for the drill.');
    await button(page, 'Approve swap?', 'Reject').click();
    await expect(item(page, 'Approve swap?').getByRole('status')).toHaveText('Rejected.');
    await button(page, 'Approve cover?', 'Approve').click();
    await expect(item(page, 'Approve cover?').getByRole('status')).toHaveText('Approved.');
    expect(sent.filter((each) => !each.startsWith('POST notifications'))).toEqual([
      'POST swaps/swap-2/reject {"reason":"Both are needed for the drill."}',
      'POST cover-requests/cover-2/approve',
    ]);
  });
});
