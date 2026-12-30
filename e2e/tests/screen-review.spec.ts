import { expect, test, type Locator, type Page } from '@playwright/test';
import { animationsDone, axeAtBothWidths } from './axe';
import { cut, small, widestLetters } from './layout-checks';
import { signInAsAdmin } from './made-up-admin';
import { bell, item, openWithNotifications } from './made-up-notifications';
import { openWeek, type Place } from './made-up-week';

/**
 * What the review of every screen found and corrected (SCRUM-182), so that it does not come back: see
 * docs/testing/functional/2026-12-29-scrum-182-screen-review. In a browser, because jsdom has no layout. TC-SCRUM-182-07,
 * every page at five widths, is in shell.spec.ts, and TC-SCRUM-182-03, what is said while it loads, in the unit tests.
 */

const DIALOG = 'mat-dialog-container';

/** Where each part is, all at the same moment: something that loads can still move the page between two measures. */
async function boxes(...parts: Locator[]): Promise<DOMRect[]> {
  const all = await Promise.all(parts.map((each) => each.elementHandle()));
  return parts[0].page().evaluate((elements) => elements.map((each) => each!.getBoundingClientRect().toJSON()), all);
}

/** One request of extra hours to decide, made up: the page asks for nothing else about it. */
async function openExtraHours(page: Page): Promise<void> {
  const request = {
    id: 'extra-1',
    kind: 'CALL_OUT',
    status: 'WAITING',
    shiftStartsAt: null,
    startsAt: '2026-12-22T20:00:00Z',
    endsAt: '2026-12-23T02:30:00Z',
    reason: 'Synthetic reason',
    rejectionReason: null,
    contestComment: null,
    finalRejectionReason: null,
    decidedAt: null,
  };
  const weeks = [{ week: '2026-W52', approvedMinutes: 0, requestMinutes: 390, limitHours: 10, overLimit: false }];
  await page.route('**/api/v1/extra-hours/reviews', (route) =>
    route.fulfill({ json: { toDecide: [{ memberName: 'Tiago Vaz', version: 0, request, weeks }], decided: [] } }),
  );
  await page.goto('/extra-hours');
}

/** What makes two buttons look the same, and where the second one is from the first. */
async function look(first: Locator, second: Locator): Promise<object> {
  const [left, right] = await boxes(first, second);
  const styles = [];
  for (const button of [first, second]) {
    styles.push(
      await button.evaluate((each) => {
        const style = getComputedStyle(each);
        const { height, color, backgroundColor, borderTopColor, borderTopWidth, borderRadius, fontSize, fontWeight } = style;
        return { height, color, backgroundColor, borderTopColor, borderTopWidth, borderRadius, fontSize, fontWeight };
      }),
    );
  }
  return {
    styles,
    sameLine: left.y === right.y,
    gap: Math.round(right.x - left.x - left.width),
    halves: Math.abs(left.width - right.width) <= 2,
  };
}

/** The words of the free slots of the hour grid that are cut: neither all in their slot nor all out of it, not drawn. */
const slotsCut = (page: Page) =>
  page.locator('.add-slot').evaluateAll((slots) =>
    slots.flatMap((slot) => {
      const inside = slot.getBoundingClientRect();
      const texts = document.createTreeWalker(slot, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      while (texts.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        for (const line of Array.from(range.getClientRects()).filter((each) => each.width > 0)) {
          const out = line.left >= inside.right - 1;
          const whole =
            line.left >= inside.left && line.right <= inside.right && line.top >= inside.top && line.bottom <= inside.bottom;
          if (!whole && !out) {
            found.push(`${slot.getAttribute('aria-label')}: ${texts.currentNode.textContent}`);
          }
        }
      }
      return found;
    }),
  );

test.describe('What the review of every screen corrected (SCRUM-182)', () => {
  test('TC-SCRUM-182-01 in the weekly schedule of a phone or a tablet, every shift is as wide as the page, under "Published"', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openWeek(page, 'Synthetic Member');
    await page.getByRole('button', { name: 'Weekly Schedule' }).click();
    const shifts = page.locator('.day-list app-shift-card');
    await expect(shifts).toHaveCount(4); // The click ends before the page draws the week
    for (const width of [320, 360, 768]) {
      await page.setViewportSize({ width, height: 740 });
      const cards = await shifts.evaluateAll((all) => all.map((each) => each.getBoundingClientRect().width));
      expect(cards.length).toBe(4);
      expect(new Set(cards), `at ${width} px`).toEqual(new Set([width - 32]));
      // The status is still beside the first title, and not over it
      const [status, title] = await boxes(page.locator('output.week-status'), page.locator('.day-title').first());
      expect(status.y).toBeLessThan(title.y + title.height);
      expect(status.x).toBeGreaterThanOrEqual(title.x + title.width);
    }
  });

  test('TC-SCRUM-182-02 "Approve" and "Reject" look the same in the notifications and in Extra hours', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openWithNotifications(page, 'Synthetic Supervisor');
    await bell(page).click();
    const asked = item(page, 'Approve swap?');
    const answer = (name: string) => asked.getByRole('button', { name, exact: true });
    await animationsDone(page);
    const inList = await look(answer('Approve'), answer('Reject'));
    expect(inList).toMatchObject({ sameLine: true, gap: 8, halves: true });
    await answer('Reject').click();
    await expect(asked.getByRole('textbox')).toBeVisible(); // The answers are now those of the form
    const inListForm = await look(answer('Reject'), answer('Cancel'));

    await openExtraHours(page);
    const card = page.locator('app-review-card');
    const button = (name: string) => card.getByRole('button', { name });
    expect(await look(button('Approve'), button('Reject'))).toEqual(inList);
    await button('Reject').click();
    await expect(card.getByRole('textbox')).toBeVisible();
    expect(await look(button('Reject'), button('Cancel'))).toEqual(inListForm);
  });

  test('TC-SCRUM-182-08 the dates of the week are not cut in their bar, also with the widest letters', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openWeek(page, 'Synthetic Member');
    await widestLetters(page);
    for (const week of ['this week', 'the week of two years']) {
      if (week !== 'this week') {
        await page.getByRole('button', { name: 'Next week' }).click();
        await expect(page.locator('#week-range')).toHaveText('28 Dec 2026 – 3 Jan 2027');
      }
      for (const width of [320, 360, 390, 1280]) {
        await page.setViewportSize({ width, height: 740 });
        const [text, bar] = await page
          .locator('.week-toggle')
          .evaluate((toggle) => [toggle.scrollHeight, toggle.clientHeight]);
        expect(text, `${week}, ${width} px`).toBeLessThanOrEqual(bar + 1); // Both are rounded
      }
    }
  });

  test('TC-SCRUM-182-04 at 1024 and 1280 px no words of a free slot are cut, also beside an open shift', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openWeek(page, 'Synthetic Supervisor');
    await page.getByRole('button', { name: 'Edit schedule' }).click();
    for (const letters of ['of this machine', 'the widest']) {
      if (letters === 'the widest') {
        await widestLetters(page);
      }
      for (const size of [{ width: 1024, height: 768 }, { width: 1280, height: 800 }]) {
        await page.setViewportSize(size);
        const where = `${size.width} px, letters ${letters}`;
        await expect(page.locator('.add-slot')).toHaveCount(6);
        expect(await slotsCut(page), where).toEqual([]);
        await page.locator('.in-grid [data-shift-id="sat"]').click();
        const close = page.getByRole('button', { name: 'Close shift details' });
        await expect(close).toBeVisible();
        expect(await slotsCut(page), `${where}, beside a shift`).toEqual([]);
        // The times that are not drawn are still in the name of the button
        await expect(page.getByRole('button', { name: 'Add shift 20:00 – 24:00 on Saturday' })).toBeVisible();
        await close.click();
      }
    }
  });

  test('TC-SCRUM-182-05 at 320 px with the text at 200%, a long name in the swap dialog breaks and is not cut', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const name = 'Maria do Rosário Vasconcelos de Albuquerque';
    await openWithNotifications(page, 'Synthetic Member', undefined, name);
    await bell(page).click();
    await item(page, `Swap with ${name}?`).getByRole('button').first().click();
    await expect(page.getByText(`Theirs (${name})`)).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 200% !important; }' });
    await animationsDone(page);
    expect(await cut(page, '', `${DIALOG} .swap-shifts`)).toEqual([]);
  });

  test('TC-SCRUM-182-06 "Choose a week" and the "+" of each day are 44 px or more, and "Licence class" is beside its list', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openWeek(page, 'Synthetic Supervisor');
    await page.getByRole('button', { name: 'Edit schedule' }).click();
    await expect(page.locator('.day-add')).toHaveCount(4);
    expect(await small(page, '.week-grid')).toEqual([]);

    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByRole('button', { name: /Choose week/ }).click();
    const calendar = page.getByRole('dialog', { name: 'Choose a week' });
    await expect(calendar).toBeInViewport({ ratio: 1 });
    expect(await small(page, '#week-calendar')).toEqual([]);
    await page.setViewportSize({ width: 320, height: 480 }); // On a low screen it scrolls, down to its last button
    await calendar.getByRole('button', { name: 'Go to this week' }).scrollIntoViewIfNeeded();
    await expect(calendar.getByRole('button', { name: 'Go to this week' })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 360, height: 740 });
    await page.locator('[data-shift-id="sat"]').click();
    await page.getByRole('button', { name: 'Edit times and places' }).click();
    await expect(page.getByLabel('Start')).toBeVisible(); // Its files come now (SCRUM-190)
    const licence = page.getByLabel('Licence class');
    const [words, list] = await licence.evaluate((each) => {
      const range = document.createRange();
      range.selectNodeContents(each.parentElement!.firstChild!);
      return [range.getBoundingClientRect().toJSON(), each.getBoundingClientRect().toJSON()] as DOMRect[];
    });
    expect(words.right).toBeLessThan(list.left);
    expect(words.top).toBeGreaterThan(list.top);
    expect(words.bottom).toBeLessThan(list.bottom);
  });

  test('TC-SCRUM-182-21 at 320 px "6 h 30 min" is on one line in Extra hours', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openWeek(page, 'Synthetic Supervisor');
    await openExtraHours(page);
    await expect(page.locator('app-review-card')).toContainText('(6 h 30 min)');
    for (const letters of ['of this machine', 'the widest']) {
      if (letters === 'the widest') {
        await widestLetters(page);
      }
      const lines = await page.locator('app-review-card').evaluate((card) => {
        const texts = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        const found: number[] = [];
        while (texts.nextNode()) {
          for (const { index } of texts.currentNode.textContent!.matchAll(/6\sh\s30\smin/g)) {
            const range = document.createRange();
            range.setStart(texts.currentNode, index);
            range.setEnd(texts.currentNode, index + 10);
            found.push(new Set(Array.from(range.getClientRects(), (each) => Math.round(each.top))).size);
          }
        }
        return found;
      });
      expect(lines.length, letters).toBeGreaterThan(0);
      expect(new Set(lines), letters).toEqual(new Set([1]));
    }
  });

  test('TC-SCRUM-182-22 "Close" is the X at the top of the swap dialog, and the answers are together under it', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openWithNotifications(page, 'Synthetic Member');
    await bell(page).click();
    await item(page, /^.*Swap with/).getByRole('button').first().click();
    const dialog = page.locator(DIALOG);
    const close = dialog.getByRole('button', { name: 'Close' });
    await expect(dialog.getByRole('button', { name: 'Accept' })).toBeVisible();
    for (const width of [320, 360, 1280]) {
      await page.setViewportSize({ width, height: 740 });
      await animationsDone(page);
      const [all, title, x] = await boxes(dialog, dialog.getByRole('heading'), close);
      expect(Math.min(x.width, x.height), `${width} px`).toBeGreaterThanOrEqual(44);
      expect(x.y + x.height / 2, `${width} px`).toBeLessThan(title.y + title.height);
      expect(all.x + all.width - x.x - x.width, `${width} px`).toBeLessThanOrEqual(24);
      const [accept, decline] = await boxes(dialog.getByRole('button', { name: 'Accept' }), dialog.getByRole('button', { name: 'Decline' }));
      expect(Math.abs(accept.y + accept.height / 2 - decline.y - decline.height / 2), `${width} px`).toBeLessThanOrEqual(1);
    }
    await close.click();
    await expect(dialog).toHaveCount(0);
  });

  test('TC-SCRUM-182-23 at 320 px what someone answered goes under their name, and the arrow stays at the end of the row', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openWeek(page, 'Synthetic Supervisor');
    await widestLetters(page);
    await page.locator('[data-shift-id="sun"]').click();
    const row = page.getByRole('button', { name: /^Filipe Simões/ });
    await expect(row).toContainText('Not answered');
    const [all, name, answer, arrow] = await boxes(row, row.locator('strong'), row.locator('.answer'), row.locator('.expand'));
    expect(answer.y).toBeGreaterThanOrEqual(name.y + name.height);
    expect(Math.abs(answer.x - name.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(arrow.y + arrow.height / 2 - all.y - all.height / 2)).toBeLessThanOrEqual(2);
    expect(await cut(page, '', 'app-shift-panel .row')).toEqual([]);
  });

  test('TC-SCRUM-182-24 a chosen role is light blue with its tick, and there is no empty space under "Requires TAS"', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openWeek(page, 'Synthetic Supervisor');
    await page.getByRole('button', { name: 'Edit schedule' }).click();
    await page.locator('[data-shift-id="sat"]').click();
    await page.getByRole('button', { name: 'Edit times and places' }).click();
    const role = page.getByRole('button', { name: 'Driver', exact: true });
    await expect(role).toHaveAttribute('aria-pressed', 'true');
    await expect(role).toHaveCSS('background-color', 'rgb(214, 231, 250)');
    await expect(role.locator('svg')).toBeVisible();
    const section = page.locator('.role-section').first();
    const [frame, tas] = await boxes(section, section.locator('.tas-switch'));
    expect(frame.y + frame.height - tas.y - tas.height).toBeLessThanOrEqual(16);
  });

  test('TC-SCRUM-182-25 at 1024 px the status and the buttons of the week stay on the right when they take two lines', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openWeek(page, 'Synthetic Supervisor');
    await widestLetters(page);
    await page.getByRole('button', { name: 'Edit schedule' }).click();
    const status = page.locator('output.week-status');
    const publish = page.getByRole('button', { name: /^Publish/ });
    const [first, last] = await boxes(status, publish);
    expect(Math.abs(first.x + first.width - last.x - last.width)).toBeLessThanOrEqual(first.y + first.height <= last.y ? 1 : 1024);
    expect(1024 - last.x - last.width).toBeLessThanOrEqual(24);
    expect(1024 - first.x - first.width).toBeLessThanOrEqual(first.y + first.height <= last.y ? 24 : 1024);
  });

  for (const width of [1024, 1280]) {
    test(`TC-SCRUM-182-34 at ${width} px the arrows of the week stay where they are, whatever the week`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await openWeek(page, 'Synthetic Supervisor');
      const next = page.getByRole('button', { name: 'Next week', exact: true });
      const dates = page.locator('#week-range');
      const places: number[] = [];
      for (let week = 0; week < 4; week++) {
        places.push(Math.round((await next.boundingBox())!.x));
        const shown = await dates.innerText();
        await next.click();
        await expect(dates).not.toHaveText(shown); // Measured only when the next week is on the screen
      }
      expect(new Set(places).size, `where the arrow is: ${places}`).toBe(1);
    });
  }

  test('TC-SCRUM-182-43 on a computer, a week that a member opens for the first time shows its shifts, and they open', async ({ page }) => {
    // In WebKit, the engine of Safari, the grid took the place of a note with days of no height: "Published", and an empty
    // week. Only the boxes are read, because a picture puts it right. Chromium never had it, and CI runs only Chromium
    const places: Place[] = [{ role: 'CREW_MEMBER', name: 'me' }];
    const later = {
      '2026-W53': [{ id: 'second', date: '2026-12-30', places }],
      '2027-W01': [{ id: 'third', date: '2027-01-07', places }],
      '2027-W02': [{ id: 'fourth', date: '2027-01-13', places }],
    };
    await page.setViewportSize({ width: 1280, height: 800 });
    await openWeek(page, 'Synthetic Member', { later });
    const flat: string[] = [];
    for (const [{ id }] of Object.values(later)) {
      await page.getByRole('button', { name: 'Next week', exact: true }).click();
      const day = page.locator(`.day-column:has([data-shift-id="${id}"])`);
      await day.waitFor({ state: 'attached' });
      await page.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))));
      const [column, card] = await day.evaluate((each) =>
        [each, each.querySelector('.shift-card')!].map((part) => Math.round(part.getBoundingClientRect().height)),
      );
      // The shift takes 12 of the 24 hours of its day
      if (column < 300 || card < column / 3) {
        flat.push(`${id}: day ${column} px, shift ${card} px`);
      }
    }
    expect(flat).toEqual([]);
    await page.locator('[data-shift-id="fourth"]').click();
    await expect(page.getByRole('region', { name: 'Shift details' })).toBeVisible();
  });

  for (const width of [320, 360]) {
    test(`TC-SCRUM-182-35 at ${width} px an open place says what a tap on it shows, and its words are not cut`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await openWeek(page, 'Synthetic Supervisor');
      const panel = page.locator('app-shift-panel');
      const place = panel.getByRole('listitem').filter({ hasText: 'Nobody yet' });
      await page.locator('[data-shift-id="sat"]').click();
      await expect(place).toBeVisible();
      await expect(place).not.toContainText('Add someone'); // It can only be read
      await page.getByRole('button', { name: 'Close shift details' }).click();

      await page.getByRole('button', { name: 'Edit schedule' }).click();
      await page.locator('[data-shift-id="sat"]').click();
      await expect(place).toContainText('Nobody yet. Add someone');
      expect(await cut(page, '', 'app-shift-panel .row')).toEqual([]);
      await place.getByRole('button').click();
      await expect(panel.getByRole('heading', { name: 'Add a driver' })).toBeVisible();
    });
  }

  test('TC-SCRUM-182-41 Members and Settings from 320 to 1280 px: fields side by side are level, and nothing is cut', async ({ page }) => {
    const SWITCH = 'mat-slide-toggle, mat-slide-toggle *, div:has(> mat-slide-toggle)'; // The circle it draws when touched is wider
    await signInAsAdmin(page);
    const found: string[] = [];
    for (const path of ['/members', '/settings']) {
      await page.goto(path);
      await expect(page.locator(path === '/members' ? '.expiring li' : '#overloadMinimum, #weekly-volunteer')).toHaveCount(2);
      const save = page.getByRole('button', { name: 'Save changes' });
      if (path === '/settings') {
        // A field with an error under it stays level with the other
        await page.getByLabel('Times the average').fill('0');
        await save.press('Enter'); // A click leaves the circle of Material, which is wider than the button
        await expect(page.getByLabel('Times the average')).toBeFocused();
      }
      for (const width of [320, 360, 768, 1024, 1280]) {
        await page.setViewportSize({ width, height: 740 });
        const level = await page.locator('main .grid').evaluateAll((rows) =>
          rows
            .map((row) => Array.from(row.querySelectorAll('input'), (field) => Math.round(field.getBoundingClientRect().top)))
            .filter((tops) => new Set(tops).size > 1),
        );
        // The rank that may approve is read whole in its closed list
        const rank = await page.locator('#approvingRank').evaluateAll((lists) =>
          (lists as HTMLSelectElement[]).filter((list) => {
            const style = getComputedStyle(list);
            const text = document.createElement('canvas').getContext('2d')!;
            text.font = style.font;
            const room = list.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 20; // Its arrow
            return text.measureText(list.selectedOptions[0].text.trim()).width > room;
          }).length,
        );
        found.push(
          ...level.map((tops) => `${path}, ${width} px: not level, ${tops.join(' and ')}`),
          ...(rank > 0 ? [`${path}, ${width} px: the rank is cut`] : []),
          ...(await cut(page, SWITCH)).map((part) => `${path}, ${width} px: cut ${part}`),
          ...(await small(page)).map((part) => `${path}, ${width} px: small ${part}`),
        );
      }
      found.push(...(await axeAtBothWidths(page, path)));
    }
    expect(found).toEqual([]);
  });

  test('TC-SCRUM-182-26 the second button is the same in the whole app: blue, with a line of 2 px, as high as the first', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await openWeek(page, 'Synthetic Supervisor');
    const style = (button: Locator) =>
      button.evaluate((each) => {
        const { color, backgroundColor, borderTopColor, borderTopWidth, borderRadius, fontSize, fontWeight } = getComputedStyle(each);
        return { color, backgroundColor, borderTopColor, borderTopWidth, borderRadius: parseFloat(borderRadius) > 20, fontSize, fontWeight };
      });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const sameHeight = async (second: string, first: string) => {
      const [a, b] = await boxes(button(second), button(first));
      expect(a.height, second).toBe(b.height);
    };
    const blue = 'rgb(11, 92, 171)';
    const edit = await style(button('Edit schedule'));
    expect(edit).toMatchObject({ color: blue, borderTopColor: blue, borderTopWidth: '2px' });

    await button('Edit schedule').click();
    await page.getByRole('button', { name: 'Add shift on Friday 25 December' }).click();
    // Its code comes with the first tap, and it has the focus once it is open: until then it is still growing
    await expect(page.getByRole('heading', { name: 'Add shift' })).toBeFocused();
    await animationsDone(page);
    expect(await style(button('Cancel')), 'a dialog').toMatchObject({ ...edit, backgroundColor: expect.anything() });
    await sameHeight('Cancel', 'Create shift');
    await button('Cancel').click();

    await openExtraHours(page);
    expect(await style(button('Reject')), 'Extra hours').toMatchObject({ ...edit, backgroundColor: expect.anything() });
    await sameHeight('Reject', 'Approve');

    // A native one
    await page.route('**/api/v1/unavailability-messages/settings', (route) => route.fulfill({ json: { aiEnabled: true } }));
    await page.goto('/unavailability');
    expect(await style(button('Pick the dates myself')), "When I can't").toMatchObject({ ...edit, backgroundColor: expect.anything() });
    await sameHeight('Pick the dates myself', 'Send');
  });
});
