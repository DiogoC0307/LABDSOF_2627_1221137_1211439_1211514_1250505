import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe } from './axe';
import { cut, small } from './layout-checks';
import { openWeek, SEVEN_OPEN, WEEK } from './made-up-week';
import { account, signIn } from './sign-in';

/** The Schedule and the shift, made for the phone (SCRUM-184), on a made-up week: see made-up-week.ts. */

const PHONE = { width: 360, height: 740 };

const shiftCard = (page: Page, id: string): Locator => page.locator('app-shift-card').filter({ has: page.locator(`[data-shift-id="${id}"]`) });
const details = (page: Page): Locator => page.getByRole('region', { name: 'Shift details' });

/** The page does not scroll sideways, and none of its text is cut off. */
async function nothingCut(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  // The week, and the rows of a shift, go past the margins of what is around them
  const past = 'app-schedule, app-week-schedule, .crew, :has(> .crew), .cdk-focus-trap-anchor';
  // The ripple of the button just pressed is wider than it, until it fades
  await expect.poll(() => cut(page, past)).toEqual([]);
}

test.describe('Schedule on a phone (SCRUM-184)', () => {
  test('TC-SCRUM-184-01 at 360 x 740 the shift to answer, its crew and its two answers are on the first screen; one tap answers', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const sent = await openWeek(page, 'Synthetic Member');

    // also on a shift today, the one to answer comes first
    const card = page.locator('app-shift-card').first();
    await expect(card).toContainText('Saturday 26 December');
    await expect(card).toContainText('08:00 – 20:00');
    await expect(card.locator('app-person-circle')).toHaveCount(5);
    const tabBar = (await page.locator('nav.tab-bar').boundingBox())!;
    for (const name of [/^I'm coming/, /^I can't come/]) {
      const box = (await card.getByRole('button', { name }).boundingBox())!;
      expect(box.y + box.height, `${name} above the tab bar, without scrolling`).toBeLessThanOrEqual(tabBar.y);
    }
    expect((await card.boundingBox())!.y, 'where the first shift starts').toBeLessThan(240);

    await card.getByRole('button', { name: /^I'm coming/ }).click();
    await expect(shiftCard(page, 'sat')).toContainText("You said you're coming");
    expect(sent).toEqual(['sat-3 COMING']);
    await expect(page.getByRole('heading', { name: 'Need your answer' })).toHaveCount(0);
    await expect(page.locator('[data-shift-id="sat"]')).toBeFocused();
  });

  test('TC-SCRUM-184-02 an open place is told by its words and its dashed border, not only by its colour', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openWeek(page, 'Synthetic Member');
    const card = shiftCard(page, 'sat');
    await expect(card).toContainText('Needs 1 driver');
    const borders = await card
      .locator('app-person-circle')
      .evaluateAll((circles) => circles.map((circle) => [circle.getAttribute('data-initials'), getComputedStyle(circle).borderTopStyle]));
    expect(borders.map(([initials]) => initials)).toEqual(['AR', 'DM', '+', 'SM', 'FS']);
    expect(borders.filter(([, style]) => style === 'dashed').map(([initials]) => initials)).toEqual(['+']);

    await page.locator('[data-shift-id="sat"]').click();
    const open = details(page).getByRole('listitem').filter({ hasText: 'Nobody yet' });
    await expect(open).toContainText('Driver');
    await expect(open).toContainText('Needed');
    await expect(open.locator('app-person-circle')).toHaveCSS('border-top-style', 'dashed');
  });

  test('TC-SCRUM-184-03 the supervisor goes to a day from the seven under the week, and "Publish" stays on the screen', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openWeek(page, 'Synthetic Supervisor');
    expect((await page.locator('.shift-card').first().boundingBox())!.y, 'where the first shift starts').toBeLessThan(320);

    const days = page.getByRole('group', { name: 'Go to a day' }).getByRole('button');
    await expect(days).toHaveText([/^Mon 21.*full/, /^Tue 22.*no shifts/, /^Wed 23.*no shifts/, /^Thu 24.*needs people/, /^Fri 25.*no shifts/, /^Sat 26.*needs people/, /^Sun 27.*needs people/]);
    await days.nth(6).click();
    await expect(page.getByRole('heading', { name: 'Sunday 27 December' })).toBeInViewport();
    await days.nth(0).click();
    await expect(page.getByRole('heading', { name: 'Monday 21 December' })).toBeInViewport();
    await expect(page.locator('[data-shift-id="mon"]')).toBeVisible();

    // one change: someone for the open place of Saturday
    await page.getByRole('button', { name: 'Edit schedule' }).click();
    await page.locator('[data-shift-id="sat"]').click();
    await details(page).getByRole('button', { name: /^Driver Nobody yet/ }).click();
    await expect(details(page).getByRole('heading', { name: 'Add a driver' })).toBeFocused();
    await expect(details(page)).toContainText('3 can come');
    await expect(details(page)).toContainText("2 can't come");
    await details(page).getByRole('button', { name: 'Assign Tiago Vaz as Driver' }).click();
    await expect(details(page)).toContainText('5 of 5 firefighters');
    await page.getByRole('button', { name: 'Close shift details' }).click();

    await expect(page.locator('output.week-status')).toHaveText('1 change not published');
    const publish = page.getByRole('button', { name: 'Publish', exact: true });
    const tabBar = (await page.locator('nav.tab-bar').boundingBox())!;
    for (const where of ['top', 'end'] as const) {
      await page.evaluate((to) => scrollTo(0, to === 'top' ? 0 : document.body.scrollHeight), where);
      const box = (await publish.boundingBox())!;
      expect(box.y + box.height, `Publish at the ${where} of the page`).toBeLessThanOrEqual(tabBar.y);
    }
    // nothing of the page is left under the bar
    const last = (await page.getByRole('button', { name: 'Hide earlier days' }).boundingBox())!;
    expect(last.y).toBeLessThan((await page.locator('.publish-bar').boundingBox())!.y);
  });

  test('TC-SCRUM-184-05 at 320 px nothing is cut off, with no shifts and with seven open places', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openWeek(page, 'Synthetic Member', { week: SEVEN_OPEN });
    await expect(page.getByText('You have no shifts this week.')).toBeVisible();
    await nothingCut(page);
    await page.getByRole('button', { name: 'See the weekly schedule' }).click();
    await expect(shiftCard(page, 'open').locator('app-person-circle.open')).toHaveCount(7);
    await expect(shiftCard(page, 'open')).toContainText('Needs 1 crew chief, 2 drivers, 4 crew members');
    await nothingCut(page);
    await page.locator('[data-shift-id="open"]').click();
    await expect(details(page).getByText('Nobody yet')).toHaveCount(7);
    await nothingCut(page);
  });

  test('TC-SCRUM-184-05 at 360 px with the text at 200% every word of the week and of the shift can be read', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openWeek(page, 'Synthetic Supervisor');
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await nothingCut(page);
    await widestLetters(page);
    await nothingCut(page);
    await page.locator('[data-shift-id="sat"]').click();
    await nothingCut(page);
  });

  test('TC-SCRUM-184-06 from 360 to 1440 px the list and the hour grid show the same shifts, crew and labels', async ({ page }) => {
    await openWeek(page, 'Synthetic Supervisor');
    const shown: Record<string, string[]>[] = [];
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const phone = width < 1024;
      await expect(page.locator('.day-column')).toHaveCount(phone ? 0 : 7);
      const earlier = page.getByRole('button', { name: /^Show / });
      if (phone && (await earlier.isVisible())) {
        await earlier.click();
      }
      shown.push(
        await page.locator('app-shift-card').evaluateAll((cards) =>
          Object.fromEntries(
            cards
              .map((card) => [
                card.querySelector('.shift-card')!.getAttribute('data-shift-id')!,
                [
                  card.querySelector('.shift-card')!.textContent!.replace(/\s+/g, ' ').trim(),
                  ...Array.from(card.querySelectorAll('app-person-circle'), (each) => each.getAttribute('data-initials')!),
                ],
              ] as const)
              .sort(([a], [b]) => a.localeCompare(b)),
          ),
        ),
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways at ${width}`).toBeLessThanOrEqual(0);

      // the shift: over the page, or beside the week with its buttons on the screen
      await page.locator('[data-shift-id="sun"]').first().click();
      await expect(page.getByRole('dialog', { name: 'Shift details' })).toHaveCount(phone ? 1 : 0);
      await expect(details(page).getByRole('listitem')).toHaveCount(3);
      await page.getByRole('button', { name: 'Close shift details' }).click();
      await expect(page.locator('[data-shift-id="sun"]').first()).toBeFocused();
    }
    expect(Object.keys(shown[0])).toEqual(['mon', 'sat', 'sun', 'thu', 'thu-night']);
    for (const other of shown.slice(1)) {
      expect(other).toEqual(shown[0]);
    }
  });

  test('TC-SCRUM-184-06 from 360 to 1440 px "My covers" (SCRUM-82) is below the shifts of the member and as wide', async ({ page }) => {
    await openWeek(page, 'Synthetic Member');
    const covers = page.getByRole('region', { name: 'My covers, last 12 months' });
    for (const width of [360, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const shifts = page.locator(width < 1024 ? '.need-answer app-shift-card' : '.week-grid');
      await expect(shifts).toBeVisible();
      const [week, card] = [(await shifts.boundingBox())!, (await covers.boundingBox())!];
      expect([card.x, card.width], `at ${width} px`).toEqual([week.x, week.width]);
      expect(card.y).toBeGreaterThan(week.y + week.height);
    }
    await page.getByRole('button', { name: 'Weekly Schedule' }).click();
    await expect(covers).toBeHidden();
  });

  test('TC-SCRUM-184-07 "I can\'t come" names the shift and changes nothing until it is confirmed', async ({ page }) => {
    await page.setViewportSize(PHONE);
    const sent = await openWeek(page, 'Synthetic Member');
    const cannot = shiftCard(page, 'sat').getByRole('button', { name: /^I can't come/ });
    const question = page.getByRole('alertdialog', { name: "Tell them you can't come?" });

    await cannot.click();
    await expect(question).toContainText('Saturday 26 December, 08:00 – 20:00. Your place opens now');
    await question.getByRole('button', { name: 'Keep my shift' }).click();
    await expect(question).toHaveCount(0);
    await expect(cannot).toBeFocused();
    expect(sent).toEqual([]);

    await cannot.click();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    expect(sent).toEqual([]);

    await cannot.click();
    await question.getByRole('button', { name: "I can't come" }).click();
    await expect(page.getByText("You said you can't come. Saturday 26 December, 08:00 – 20:00.")).toBeVisible();
    await expect(page.locator('[data-shift-id="sat"]')).toHaveCount(0);
    expect(sent).toEqual(['sat-3 CANNOT_COME']);
  });

  for (const size of [{ width: 320, height: 740 }, PHONE, { width: 1280, height: 900 }]) {
    test(`TC-SCRUM-184-10 "Register extension" (SCRUM-84) is at the bottom of one's own shift that has ended, at ${size.width} px`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      const sent = await openWeek(page, 'Synthetic Member', { professional: true });
      const register = details(page).getByRole('button', { name: 'Register extension' });
      const earlier = page.getByRole('button', { name: 'Show Monday 21 December' });

      // not on one still to come
      await page.locator('[data-shift-id="sat"]').first().click();
      await expect(details(page).getByRole('button', { name: "I'm coming" })).toBeVisible();
      await expect(register).toHaveCount(0);
      await page.getByRole('button', { name: 'Close shift details' }).click();

      if (size.width < 1024) {
        await earlier.click();
      }
      await page.locator('[data-shift-id="mon"]').first().click();
      await expect(register).toBeInViewport({ ratio: 1 });
      expect((await register.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if (size.width < 1024) {
        await nothingCut(page);
        expect(await small(page)).toEqual([]);
      }
      expect(await axe(page, 'a shift that has ended')).toEqual([]);

      await register.click();
      const form = page.getByRole('dialog', { name: 'Register extension' });
      await expect(form).toContainText('Your shift: Mon 21 Dec, 08:00 – 20:00.');
      await form.getByRole('button', { name: 'Cancel' }).click();
      await expect(form).toHaveCount(0);
      await expect(register).toBeFocused();
      expect(sent).toEqual([]);
    });
  }

  test('TC-SCRUM-184-10 a volunteer has no "Register extension", and no empty bar at the bottom of the shift', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openWeek(page, 'Synthetic Member');
    await page.getByRole('button', { name: 'Show Monday 21 December' }).click();
    await page.locator('[data-shift-id="mon"]').click();
    await expect(details(page).getByRole('listitem')).toHaveCount(3);
    await expect(details(page).locator('footer')).toBeHidden();
  });

  test('TC-SCRUM-184-09 the shift works with the keyboard only: the focus stays in it, and Escape goes back to the card', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openWeek(page, 'Synthetic Member');
    await page.locator('[data-shift-id="sat"]').focus();
    await page.keyboard.press('Enter');
    await expect(details(page).getByRole('heading', { name: '08:00 – 20:00' })).toBeFocused();
    const reached = new Set<string>();
    for (let step = 0; step < 6; step++) {
      await page.keyboard.press('Tab');
      reached.add(await page.evaluate(() => document.activeElement!.ariaLabel ?? document.activeElement!.textContent!.trim()));
    }
    expect([...reached].sort()).toEqual(['Ask to swap', 'Close shift details', "I can't come", "I'm coming"]);
    await page.keyboard.press('Escape');
    await expect(details(page)).toHaveCount(0);
    await expect(page.locator('[data-shift-id="sat"]')).toBeFocused();
  });

  for (const size of [PHONE, { width: 1280, height: 900 }]) {
    const phone = size.width < 1024;

    test(`TC-SCRUM-184-09 axe finds nothing serious in any state at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      const found: string[] = [];
      const check = async (where: string): Promise<void> => {
        found.push(...(await axe(page, where)));
        if (phone) {
          found.push(...(await small(page)).map((target) => `${where}: small target ${target}`));
        }
      };
      await openWeek(page, 'Synthetic Supervisor', { staleRisk: true });
      await expect(page.getByText('This fire risk may be out of date')).toBeVisible();
      await check('the week, published');
      await page.locator('[data-shift-id="sat"]').first().click();
      await details(page).getByRole('button', { name: /^Ana Rocha/ }).click();
      await check('a shift, with what can be done for a person');
      await page.getByRole('button', { name: 'Close shift details' }).click();
      await page.getByRole('button', { name: 'Edit schedule' }).click();
      await page.locator('[data-shift-id="sat"]').first().click();
      await details(page).getByRole('button', { name: /^Driver Nobody yet/ }).click();
      await expect(details(page)).toContainText('3 can come');
      await check('the people for a place');
      await details(page).getByRole('button', { name: 'Assign Tiago Vaz as Driver' }).click();
      await details(page).getByRole('button', { name: 'Edit times and places' }).click();
      await check('times and places');
      await page.getByRole('button', { name: 'Close shift details' }).click();
      await check('one change not published');
      expect(found).toEqual([]);
    });

    test(`TC-SCRUM-184-09 axe finds nothing serious for a member at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      await openWeek(page, 'Synthetic Member');
      await expect(page.getByRole('region', { name: 'My covers, last 12 months' })).toBeVisible();
      const found = await axe(page, 'My Shifts');
      if (phone) {
        found.push(...(await small(page)));
        await page.getByRole('button', { name: 'Show Monday 21 December' }).click();
        found.push(...(await axe(page, 'with the earlier day')));
      }
      await page.locator('[data-shift-id="sat"]').first().click();
      found.push(...(await axe(page, 'a shift')));
      await details(page).getByRole('button', { name: "I can't come" }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      found.push(...(await axe(page, "Tell them you can't come?")));
      expect(found).toEqual([]);
    });
  }
});

/**
 * Makes every letter as wide as in Verdana and DejaVu Sans, the widest fonts the app is read in (Windows and the CI's
 * Linux have other ones), so what fits here fits in all of them, whatever this machine has.
 */
async function widestLetters(page: Page): Promise<void> {
  const missing = await page.evaluate(() => {
    const sample = document.body.appendChild(document.createElement('span'));
    sample.style.cssText = 'position: absolute; font-size: 100px; font-weight: 600; white-space: nowrap';
    sample.textContent = "Schedule When I can't Extra hours Members Settings";
    const each = sample.getBoundingClientRect().width / 100 / sample.textContent.length;
    sample.remove();
    return Math.max(0, 0.6 - each);
  });
  await page.addStyleTag({ content: `*:not(mat-icon) { letter-spacing: ${missing}em !important; }` });
}

/**
 * The words on the cards of the hour grid that are not whole on their card, and the circles that are cut. The circles
 * that do not fit are out of the card, and not cut.
 */
const cutOnCards = (page: Page) =>
  page.locator('app-shift-card.in-grid').evaluateAll((cards) =>
    cards.flatMap((card) => {
      const box = card.getBoundingClientRect();
      return Array.from(card.querySelectorAll<HTMLElement>('.time > span, .tag, .coming, app-person-circle'))
        .filter((part) => {
          const at = part.getBoundingClientRect();
          const whole =
            at.left >= box.left && at.right <= box.right && at.bottom <= box.bottom && part.scrollWidth <= part.clientWidth;
          return !whole && !(part.localName === 'app-person-circle' && at.left >= box.right);
        })
        .map((part) => `${card.querySelector('.shift-card')!.getAttribute('data-shift-id')}: ${part.textContent || 'circle'}`);
    }),
  );

test.describe('Schedule on a tablet and a computer (SCRUM-184)', () => {
  for (const { who, professional, links } of [
    { who: 'Synthetic Member', professional: false, links: 2 },
    { who: 'Synthetic Supervisor', professional: false, links: 4 },
    { who: 'Synthetic Admin', professional: true, links: 5 },
  ]) {
    test(`TC-SCRUM-184-11 from 768 to 1440 px the top bar fits, with the ${links} entries of ${who}`, async ({ page }) => {
      await page.route(
        (url) => /^\/api\/v1\/members\/[^/]+$/.test(url.pathname),
        (route) => route.fulfill({ json: { serviceType: professional ? 'PROFESSIONAL' : 'VOLUNTEER' } }),
      );
      await page.setViewportSize({ width: 1440, height: 900 });
      await signIn(page, who);
      const bar = page.locator('header:visible');
      await expect(bar.getByRole('link')).toHaveCount(links);
      await widestLetters(page);
      for (const width of [768, 800, 1023, 1024, 1100, 1279, 1280, 1366, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways at ${width}`).toBe(0);
        expect(await bar.evaluate((each) => each.clientHeight), `height at ${width}`).toBe(64);
        await expect(account(page)).toBeInViewport({ ratio: 1 });
        // the name of the app, each entry and the bell, one after the other
        const apart = await bar.evaluate((each) => {
          const boxes = Array.from(each.querySelectorAll('.text-error + span, nav a, app-notification-bell'), (part) => part.getBoundingClientRect());
          return boxes.slice(1).map((box, index) => Math.round(box.left - boxes[index].right));
        });
        expect(Math.min(...apart), `gaps at ${width}: ${apart.join(', ')}`).toBeGreaterThanOrEqual(4);
      }
    });
  }

  for (const { who, week, name } of [
    { who: 'Synthetic Member', week: WEEK, name: 'My Shifts' },
    { who: 'Synthetic Supervisor', week: WEEK, name: 'the week' },
    { who: 'Synthetic Supervisor', week: SEVEN_OPEN, name: 'seven open places' },
  ] as const) {
    test(`TC-SCRUM-184-12 at 1024 and 1280 px no text of a card is cut, also beside an open shift: ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await openWeek(page, who, { week });
      const first = page.locator('.in-grid .shift-card').first();
      const said = await first.textContent();
      for (const letters of ['of this machine', 'the widest']) {
        if (letters === 'the widest') {
          await widestLetters(page);
        }
        for (const size of [{ width: 1024, height: 768 }, { width: 1280, height: 800 }]) {
          await page.setViewportSize(size);
          expect(await cutOnCards(page), `${size.width} px, letters ${letters}`).toEqual([]);
          await first.click();
          await expect(details(page).getByRole('listitem').first()).toBeVisible();
          expect(await cutOnCards(page), `${size.width} px, beside a shift, letters ${letters}`).toEqual([]);
          // a screen reader has the same words as on a wide card
          await expect(first).toHaveAccessibleName(said!.replace(/\s+/g, ' ').trim());
          await page.getByRole('button', { name: 'Close shift details' }).click();
        }
      }
    });
  }
});
