import { expect, test, type Locator, type Page } from '@playwright/test';
import { animationsDone, axeAtBothWidths } from './axe';
import { bell, item, list, openWithNotifications } from './made-up-notifications';
import { WEEK, openWeek } from './made-up-week';
import { signIn } from './sign-in';

/**
 * The part of the accessibility review that a machine can do (SCRUM-189, RNF10), on the states that no other test opens:
 * axe, and what axe does not see. The table of every screen, role and state, with the test that covers it, is in
 * docs/testing/functional/2026-12-30-scrum-189-accessibility. What the pages ask is answered here, so nothing is saved.
 */
const PHONE = { width: 360, height: 740 };
const COMPUTER = { width: 1280, height: 900 };
const ZOOMED = { width: 320, height: 256 }; // A window of 1280 x 1024 px at 400% (WCAG 1.4.10)
const MODAL = 'mat-dialog-container, .panel, #week-calendar, .sheet--over';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true });
const panel = (page: Page) => page.locator('app-shift-panel');
const dialog = (page: Page) => page.locator('mat-dialog-container');
const shift = (page: Page, id: string) => page.locator(`[data-shift-id="${id}"]`).last();

const fails = (page: Page, address: string | RegExp | ((url: URL) => boolean)) =>
  page.route(address, (route) => route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>503</h1>' }));
const answers = (page: Page, address: string | RegExp, json: unknown) => page.route(address, (route) => route.fulfill({ json }));

const settled = (page: Page) => page.evaluate(() => new Promise((done) => setTimeout(done, 100)));

/** With more space between letters, words and lines (WCAG 1.4.12), the text that its box now cuts and did not before. */
async function cutBySpacing(page: Page): Promise<string[]> {
  const cutNow = () =>
    page.evaluate(() => {
      // Cut by design, and said whole somewhere else: a card with the short words in place of the long ones, the name in the
      // bar (whole in "Your account") and the hours of a free time beside an open shift (on the grid)
      const byDesign = '.words, .session, .add-slot, mat-icon, .sr-only, .cdk-visually-hidden, option';
      const cut = new Set<string>();
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const parent = texts.currentNode.parentElement!;
        const text = texts.currentNode.textContent!.trim();
        if (!text || parent.closest(byDesign) || !parent.checkVisibility({ visibilityProperty: true })) {
          continue;
        }
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        const at = range.getBoundingClientRect();
        for (let box: Element | null = parent; box && box !== document.body; box = box.parentElement) {
          const { overflowX, overflowY } = getComputedStyle(box);
          if (/auto|scroll/.test(overflowX + overflowY)) {
            break; // It can be scrolled to
          }
          const edge = box.getBoundingClientRect();
          const wide = overflowX !== 'visible' && (at.right > edge.right + 1 || at.left < edge.left - 1);
          const tall = overflowY !== 'visible' && (at.bottom > edge.bottom + 3 || at.top < edge.top - 3);
          if (wide || tall) {
            cut.add(text);
            break;
          }
        }
      }
      return [...cut];
    });
  const before = await cutNow();
  const spacing = await page.addStyleTag({
    content:
      '*:not(mat-icon) { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }',
  });
  await settled(page); // Material makes room for the longer label of a box
  const after = await cutNow();
  await spacing.evaluate((style) => (style as unknown as HTMLElement).remove());
  return after.filter((text) => !before.includes(text));
}

/** Zoomed to 400%: a page that scrolls sideways, and the controls of what is open that the focus does not bring to the screen. */
const outOfReachZoomed = (page: Page) =>
  page.evaluate((modal) => {
    const open = Array.from(document.querySelectorAll(modal)).at(-1) ?? document;
    (document.activeElement as HTMLElement).blur(); // What has the focus already would not come to the screen
    const out = Array.from(open.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea'))
      .filter((control) => control.checkVisibility({ visibilityProperty: true }) && !(control as HTMLButtonElement).disabled)
      .filter((control) => {
        control.focus();
        const { top, bottom, left, right } = control.getBoundingClientRect();
        const [from, to] = [Math.max(top, 0), Math.min(bottom, innerHeight)];
        // The box of the label counts, and the list of times that opens over what has the focus
        const itself = control.closest('label, .mat-mdc-form-field') ?? control;
        const seen = [0.25, 0.5, 0.75].filter((part) => {
          const at = from < to ? document.elementFromPoint((left + right) / 2, from + (to - from) * part) : null;
          return itself.contains(at) || at?.closest('.mat-mdc-autocomplete-panel');
        });
        return document.activeElement === control && seen.length < 2; // Half of it, not a line of it
      })
      .map((control) => `out of reach: ${control.ariaLabel ?? control.innerText ?? control.outerHTML.slice(0, 80)}`);
    const wider = document.documentElement.scrollWidth - innerWidth;
    return wider > 0 ? [...out, `scrolls ${wider} px sideways`] : out;
  }, MODAL);

/** What is wrong with what is open now. */
async function review(page: Page, where: string): Promise<string[]> {
  const found = await axeAtBothWidths(page, where);
  const before = page.viewportSize()!;
  await page.setViewportSize(PHONE); // Where there is least room
  found.push(...(await cutBySpacing(page)).map((text) => `${where}, more space: cut "${text}"`));
  await page.setViewportSize(ZOOMED);
  await settled(page); // The CDK moves what is open 20 ms after the size changes
  found.push(...(await outOfReachZoomed(page)).map((what) => `${where}, 400%: ${what}`));
  await page.setViewportSize(before);
  return found;
}

/** Opened and closed with Escape, the focus goes back to what opened it (2.4.3). Opens it again, for the review. */
async function givesTheFocusBack(page: Page, opener: Locator, opened: Locator): Promise<void> {
  await opener.click();
  await expect(opened).toBeVisible();
  await animationsDone(page);
  await page.keyboard.press('Escape');
  await expect(opened).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(opened).toBeVisible();
}

/** Tab until the control has the focus, as with no mouse; fails when it can't be reached. */
async function tabTo(page: Page, control: Locator): Promise<void> {
  for (let presses = 0; presses < 40; presses++) {
    await page.keyboard.press('Tab');
    if (await control.evaluateAll((all) => all.includes(document.activeElement as HTMLElement & SVGElement))) {
      return;
    }
  }
  await expect(control, 'reached with Tab').toBeFocused();
}

test.describe('Accessibility review (SCRUM-189)', () => {
  test.use({ actionTimeout: 15_000, viewport: PHONE });

  test('TC-SCRUM-189-03 a member: the calendar, an answer that fails, a swap to ask for, and the notifications', async ({ page }) => {
    const found: string[] = [];
    const check = async (where: string) => found.push(...(await review(page, where)));
    const light = async (where: string) => found.push(...(await axeAtBothWidths(page, where)));
    await openWithNotifications(page, 'Synthetic Member');
    const me = await page.evaluate(() => (JSON.parse(localStorage.getItem('escala.session')!) as { memberId: string }).memberId);

    const week = button(page, /^This week/);
    await givesTheFocusBack(page, week, page.locator('.calendar-week').first());
    await check('Choose a week');
    await page.keyboard.press('Escape');

    await fails(page, '**/presence');
    const onCard = page.locator('app-shift-card').getByRole('button', { name: /^I'm coming/ }).first();
    await onCard.click();
    await expect(page.locator('main').getByRole('alert')).toBeVisible();
    await light('My Shifts, answer not sent');
    await shift(page, 'sat').click();
    await panel(page).getByRole('button', { name: "I'm coming" }).click();
    await expect(panel(page).getByRole('alert')).toBeVisible();
    await check('My shift, answer not sent');
    await page.unroute('**/presence');
    await panel(page).getByRole('button', { name: "I'm coming" }).click(); // The made-up week answers now
    await expect(panel(page).getByRole('button', { name: "I'm coming" })).toHaveCount(0);
    await check('My shift, answered');

    const ask = button(page, 'Ask to swap');
    await givesTheFocusBack(page, ask, dialog(page).getByRole('button', { name: /^Ask Filipe Simões/ }));
    await check('Ask to swap');
    await page.route('**/api/v1/swaps', (route) => route.fulfill({ status: 409, json: { code: 'SWAP_ALREADY_ASKED' } }), { times: 1 });
    await dialog(page).getByRole('button', { name: /^Ask Filipe Simões/ }).click();
    await expect(dialog(page).getByRole('alert')).toBeVisible();
    await check('Ask to swap, refused');
    await dialog(page).getByRole('button', { name: /^Ask Filipe Simões/ }).click();
    await expect(dialog(page).getByRole('status')).toHaveText(/^Asked\./); // Said, not only shown (4.1.3)
    await check('Ask to swap, asked');
    await page.keyboard.press('Escape');
    await expect(ask).toBeFocused();
    await answers(page, '**/api/v1/swaps/options?*', []);
    await ask.click();
    await expect(dialog(page)).toContainText('Nobody with the right function');
    await check('Ask to swap, nobody');
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await expect(ask).toBeFocused();
    await button(page, 'Close shift details').click();

    await bell(page).click();
    await item(page, 'Swap with Filipe Simões?').getByRole('button').first().click();
    await dialog(page).getByRole('button', { name: 'Accept' }).click();
    await expect(dialog(page).getByText('Done')).toBeVisible();
    await light('Swap accepted');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(list(page)).toBeHidden();
    await answers(page, '**/api/v1/swaps/swap-1', {
      id: 'swap-1',
      status: 'DECLINED',
      requesterId: me,
      requesterName: 'Synthetic Member',
      requesterRole: 'CREW_MEMBER',
      requesterStartsAt: '2026-12-27T08:00:00Z',
      requesterEndsAt: '2026-12-27T20:00:00Z',
      requesterSlotId: 'sun-2',
      colleagueId: 'other',
      colleagueName: 'Inês Moreira',
      colleagueRole: 'CREW_MEMBER',
      colleagueStartsAt: '2026-12-26T08:00:00Z',
      colleagueEndsAt: '2026-12-26T20:00:00Z',
      colleagueSlotId: 'sat-3',
      week: '2026-W52',
    });
    await bell(page).click();
    const swap = item(page, /^Swap with|Swap with/).getByRole('button').first();
    await swap.click();
    await expect(button(page, 'Ask someone else')).toBeVisible();
    await check('A swap I asked for, declined');
    await page.keyboard.press('Escape');
    await expect(swap).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(bell(page)).toBeFocused();

    for (const [where, how, shown] of [
      ['Notifications, none', () => answers(page, '**/api/v1/notifications', []), page.getByText("You're all caught up")],
      ['Notifications, not loaded', () => fails(page, '**/api/v1/notifications'), list(page).getByText("Couldn't load notifications.")],
      ['Notifications, loading', () => page.route('**/api/v1/notifications', () => undefined), list(page).locator('.row--skeleton').first()],
    ] as const) {
      await how();
      await page.reload();
      await bell(page).click();
      await expect(shown).toBeVisible();
      await check(where);
    }
    expect(found).toEqual([]);
  });

  test('TC-SCRUM-189-03 a member: a week with no shifts, extra hours and what the app says over the page', async ({ page }) => {
    const found: string[] = [];
    const check = async (where: string) => found.push(...(await review(page, where)));
    const light = async (where: string) => found.push(...(await axeAtBothWidths(page, where)));
    await openWeek(page, 'Synthetic Member', { professional: true });
    await button(page, 'Weekly Schedule').click();
    await check('Weekly Schedule');
    await button(page, 'My Shifts').click();
    await button(page, 'Next week').click();
    await expect(page.getByText('You have no shifts this week.').or(page.locator('.empty-week')).first()).toBeVisible();
    await check('A week with no shifts');
    await button(page, 'Previous week').click();

    await button(page, 'Show Monday 21 December').click();
    await shift(page, 'mon').click();
    const extension = button(page, 'Register extension');
    await givesTheFocusBack(page, extension, dialog(page));
    await dialog(page).getByRole('button', { name: 'Register', exact: true }).click();
    await expect(dialog(page).getByText('Write a reason.')).toBeVisible();
    await check('Register extension, with errors');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    await expect(extension).toBeFocused();

    // A new deploy, as the service worker says it: it is blocked here, and the message is made up
    await page.evaluate(() =>
      navigator.serviceWorker.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'VERSION_READY', currentVersion: { hash: 'a' }, latestVersion: { hash: 'b' } },
        }),
      ),
    );
    await page.keyboard.press('Escape');
    await expect(page.getByRole('status').filter({ hasText: 'A new version of Escala is available.' })).toBeVisible();
    await check('A new version');

    const request = { id: 'x0', kind: 'CALL_OUT', status: 'IN_PROGRESS', shiftStartsAt: null, startsAt: '2026-12-22T20:00:00Z', endsAt: null };
    await answers(page, '**/api/v1/extra-hours', [{ ...request, reason: 'Synthetic reason' }]);
    await page.goto('/extra-hours');
    await button(page, 'Add end').click();
    await page.locator('form .send').click(); // Without the time
    await expect(page.locator('main form').getByRole('alert')).toBeVisible();
    await check('Extra hours, adding the end, with an error');

    await answers(page, '**/api/v1/unavailabilities', [
      { id: 'u1', startsAt: '2031-01-11T08:00:00Z', endsAt: '2031-01-11T14:00:00Z', source: 'FORM' },
    ]);
    await fails(page, '**/api/v1/unavailabilities/*');
    await page.goto('/unavailability');
    await button(page, /^Remove/).click();
    await expect(page.locator('main').getByRole('alert')).toBeVisible();
    await light("When I can't, not removed");

    await page.unrouteAll();
    await page.evaluate(() => localStorage.clear());
    await openWeek(page, 'Synthetic Member');
    await page.goto('/extra-hours');
    await expect(page.getByText('Only professionals register extra hours.')).toBeVisible();
    await light('Extra hours, a volunteer');
    expect(found).toEqual([]);
  });

  test('TC-SCRUM-189-03 the supervisor: adding a shift, who can come, deleting and publishing', async ({ page }) => {
    const found: string[] = [];
    const check = async (where: string) => found.push(...(await review(page, where)));
    const light = async (where: string) => found.push(...(await axeAtBothWidths(page, where)));
    await openWeek(page, 'Synthetic Supervisor');
    await button(page, 'Next week').click();
    await expect(page.locator('.add-first')).toBeVisible();
    await light('An empty week, being edited');
    await button(page, 'Previous week').click();
    await button(page, 'Edit schedule').click();
    await check('Being edited');

    const add = button(page, 'Add shift on Friday 25 December');
    await givesTheFocusBack(page, add, dialog(page).getByLabel('Start'));
    await dialog(page).getByRole('button', { name: 'Driver', exact: true }).click();
    await dialog(page).getByLabel('Driver requires TAS').check();
    await dialog(page).getByLabel('Driver with TAS').fill('9');
    await expect(page.locator('#tas-error-DRIVER')).not.toBeEmpty();
    await check('Add shift, with an error');
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();

    await page.route('**/api/v1/candidate-checks', () => undefined);
    await shift(page, 'sat').click();
    await panel(page).getByRole('button', { name: /^Ana Rocha/ }).click();
    await check('A shift being edited, a person open');
    await panel(page).getByRole('button', { name: /^Driver Nobody yet/ }).click();
    await expect(page.getByText('Checking who can come…')).toBeVisible();
    await check('Add someone, checking');
    await button(page, 'Close shift details').click();
    await fails(page, '**/api/v1/candidate-checks');
    await shift(page, 'sun').click();
    await panel(page).getByRole('button', { name: /^Crew chief Nobody yet/ }).click();
    await expect(page.getByText("Couldn't check who can come.")).toBeVisible();
    await check('Add someone, not checked');
    await button(page, 'Back to the crew').click();

    await button(page, 'Edit times and places').click();
    const remove = button(page, 'Delete shift');
    await givesTheFocusBack(page, remove, page.getByRole('alertdialog'));
    await check('Delete this shift?');
    await button(page, 'Keep shift').click();
    await panel(page).getByRole('button', { name: 'Crew chief', exact: true }).click(); // No crew chief needed: a change
    await button(page, 'Close shift details').click();

    const publish = page.locator('.btn-publish');
    await givesTheFocusBack(page, publish, page.getByRole('dialog', { name: /^Publish/ }));
    await check('Publish?');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await answers(page, '**/api/v1/schedule-publications', {
      id: 'p1',
      week: '2026-W52',
      status: 'BLOCKED',
      conflicts: [
        { type: 'INELIGIBLE', shiftKey: 'sat', shiftId: 'sat', dutyDate: '2026-12-26', memberId: 'm-tiago-vaz', role: 'DRIVER', rules: ['RN07'] },
        { type: 'EMPTY_SHIFT', shiftKey: 'sun', shiftId: 'sun', dutyDate: '2026-12-27' },
      ],
    });
    await publish.click();
    await dialog(page).getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toContainText('The schedule has conflicts');
    await check('Conflicts');
    await button(page, 'Go back and fix').click();
    await expect(dialog(page)).toHaveCount(0);
    await page.unroute('**/api/v1/schedule-publications');
    await fails(page, '**/api/v1/schedule-publications');
    await publish.click();
    await dialog(page).getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Could not publish the week.' })).toBeVisible();
    await check('Not published');
    await page.unroute('**/api/v1/schedule-publications');
    await answers(page, '**/api/v1/schedule-publications', { id: 'p1', week: '2026-W52', status: 'PUBLISHED', conflicts: [] });
    await publish.click();
    await dialog(page).getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.locator('.week-status')).toHaveText('Published');
    await light('Published');

    await answers(page, '**/api/v1/extra-hours/reviews', {
      toDecide: [
        {
          memberName: 'Synthetic Lopes',
          version: 2,
          request: {
            id: 'x50',
            kind: 'CALL_OUT',
            status: 'WAITING',
            shiftStartsAt: null,
            startsAt: '2026-12-22T20:00:00Z',
            endsAt: '2026-12-23T02:30:00Z',
            reason: 'Synthetic reason',
          },
          weeks: [{ week: '2026-W52', approvedMinutes: 300, requestMinutes: 390, limitHours: 10, overLimit: true }],
        },
      ],
      decided: [],
    });
    await fails(page, '**/api/v1/extra-hours/x50/approve');
    await page.goto('/extra-hours');
    await button(page, 'Approve').click();
    await expect(page.locator('main').getByRole('alert')).toBeVisible();
    await light('Extra hours, not decided');
    expect(found).toEqual([]);
  });

  test('TC-SCRUM-189-03 the admin: the hour limits, with errors, saved and with their history', async ({ page }) => {
    const found: string[] = [];
    const check = async (where: string) => found.push(...(await review(page, where)));
    const light = async (where: string) => found.push(...(await axeAtBothWidths(page, where)));
    await signIn(page, 'Synthetic Admin');
    // Nothing is saved: what the page writes is given back to it
    await page.route(/\/api\/v1\/(corps-settings|hour-limits)[^/]*$/, (route) =>
      route.request().method() === 'PUT' ? route.fulfill({ json: route.request().postDataJSON() }) : route.fallback(),
    );
    await page.goto('/settings');
    const weekly = page.locator('#weekly-volunteer');
    await expect(weekly).toBeVisible();
    const kept = await weekly.inputValue();
    await weekly.fill('169');
    await button(page, 'Save changes').click();
    await expect(weekly).toBeFocused();
    await expect(weekly).toHaveAttribute('aria-invalid', 'true');
    await check('Hour limits, with an error');
    await weekly.fill(kept);
    await button(page, 'Save changes').click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
    await check('Settings, saved');
    await button(page, 'History').click();
    await expect(page.locator('#hour-limits-history li').first()).toBeVisible();
    await check('Hour limits, history');

    await page.unrouteAll();
    await fails(page, /\/api\/v1\/(corps-settings|hour-limits|members)$/);
    for (const [path, what] of [
      ['/settings', 'Could not load the settings.'],
      ['/members', 'Could not load the members.'],
    ]) {
      await page.goto(path);
      await expect(page.getByRole('alert').filter({ hasText: what })).toBeVisible();
      await light(what);
    }
    expect(found).toEqual([]);
  });

  for (const size of [PHONE, COMPUTER]) {
    test(`TC-SCRUM-189-04 what has the focus is never hidden by the bars, at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      /** The controls that the top bar, the tabs or "Publish" cover, going down with Tab and up again with Shift+Tab. */
      const covered = async (): Promise<string[]> => {
        const found = new Set<string>();
        for (const key of ['Tab', 'Shift+Tab']) {
          for (let stop = 0; stop < 45; stop++) {
            await page.keyboard.press(key);
            const control = await page.evaluate(() => {
              const focused = document.activeElement as HTMLElement;
              if (focused === document.body || focused.closest('app-navbar, .publish-bar')) {
                return null;
              }
              const { left, top, width, height } = focused.getBoundingClientRect();
              const over = [0.1, 0.9].some((part) =>
                document.elementFromPoint(left + width / 2, top + height * part)?.closest('app-navbar, .publish-bar'),
              );
              return over ? (focused.ariaLabel ?? focused.innerText ?? focused.outerHTML.slice(0, 80)) : null;
            });
            if (control !== null) {
              found.add(`${key}: ${control}`);
            }
          }
        }
        return [...found];
      };
      await openWeek(page, 'Synthetic Supervisor');
      expect(await covered(), 'Schedule, supervisor').toEqual([]);
      await page.unrouteAll();
      await page.evaluate(() => localStorage.clear());
      await openWeek(page, 'Synthetic Member');
      expect(await covered(), 'My Shifts').toEqual([]);
      await page.unrouteAll();
      await page.evaluate(() => localStorage.clear());
      await signIn(page, 'Synthetic Admin');
      await page.goto('/members/new');
      await button(page, 'Add licence').click();
      expect(await covered(), 'Register member').toEqual([]);
    });

    test(`TC-SCRUM-189-05 with the keyboard only, a member answers a shift, at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      const sent = await openWeek(page, 'Synthetic Member');
      await page.reload(); // From the top of the page, as when the app opens
      await expect(shift(page, 'sat')).toBeVisible();

      await tabTo(page, page.locator('[data-shift-id="sat"]'));
      await page.keyboard.press('Enter');
      await expect(panel(page).getByRole('heading', { name: '08:00 – 20:00' })).toBeFocused();
      await tabTo(page, panel(page).getByRole('button', { name: "I'm coming" }));
      await page.keyboard.press('Enter');
      const said = page.getByRole('status');
      await expect(said.filter({ hasText: "You said you're coming. Saturday 26 December, 08:00 – 20:00." })).toHaveCount(1);
      expect(sent).toEqual(['sat-3 COMING']);

      await tabTo(page, panel(page).getByRole('button', { name: "I can't come" }));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await tabTo(page, page.getByRole('alertdialog').getByRole('button', { name: "I can't come" }));
      await page.keyboard.press('Enter');
      await expect(said.filter({ hasText: "You said you can't come. Saturday 26 December, 08:00 – 20:00." })).toBeVisible();
      expect(sent).toEqual(['sat-3 COMING', 'sat-3 CANNOT_COME']);
      expect(await page.evaluate(() => document.activeElement!.className)).toContain('week-grid'); // Not lost with the shift
    });

    test(`TC-SCRUM-189-06 with the keyboard only, a member says when they can't serve, at ${size.width} px`, async ({ page }) => {
      await page.setViewportSize(size);
      const saved: { id: string; startsAt: string; endsAt: string }[] = [];
      await page.route('**/api/v1/unavailabilities', (route) => {
        if (route.request().method() === 'GET') {
          return route.fulfill({ json: saved });
        }
        saved.push({ id: 'u1', ...(route.request().postDataJSON() as { startsAt: string; endsAt: string }) });
        return route.fulfill({ status: 201, json: saved[0] });
      });
      await answers(page, '**/api/v1/unavailability-messages/settings', { aiEnabled: true });
      await openWeek(page, 'Synthetic Member');
      await page.reload();
      await expect(shift(page, 'sat')).toBeVisible();

      await tabTo(page, page.getByRole('link', { name: "When I can't" }));
      await page.keyboard.press('Enter');
      await expect(page).toHaveTitle("When I can't – Escala");
      await tabTo(page, button(page, 'Pick the dates myself'));
      await page.keyboard.press('Enter');
      await expect(page.getByLabel('First day')).toBeFocused();
      await page.keyboard.type('02022031'); // The same day, whichever comes first in this browser, the day or the month
      await tabTo(page, page.getByLabel('Last day'));
      await page.keyboard.type('02022031');
      await tabTo(page, button(page, 'Save'));
      await page.keyboard.press('Enter');
      await expect(page.locator('.periods li')).toContainText(['Sunday 2 February 2031']);
      expect(saved).toHaveLength(1);
    });
  }

  test('TC-SCRUM-189-07 with "reduce motion" on, nothing of the app moves', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const moved: string[] = ((window as unknown as { moved: string[] }).moved = []);
      for (const kind of ['transitionrun', 'animationstart'] as const) {
        document.addEventListener(
          kind,
          ({ target }) => {
            const { transitionDuration, animationDuration } = getComputedStyle(target as Element);
            const lasts = (kind === 'transitionrun' ? transitionDuration : animationDuration).split(',').some((each) => parseFloat(each) > 0.02);
            if (lasts) {
              moved.push(`${kind} ${(target as Element).outerHTML.slice(0, 100)}`);
            }
          },
          true,
        );
      }
    });
    await openWeek(page, 'Synthetic Supervisor', { week: WEEK });
    await button(page, /^This week/).click();
    await expect(page.locator('.calendar-week:focus')).toHaveCount(1); // Open: Escape closes it now
    await page.keyboard.press('Escape');
    await expect(page.locator('.calendar-week')).toHaveCount(0);
    await shift(page, 'sun').click();
    await panel(page).getByRole('button', { name: /^Filipe Simões/ }).click();
    await expect(button(page, /^Mark as coming/)).toBeVisible();
    await button(page, 'Close shift details').click();
    await bell(page).click();
    await expect(list(page)).toBeVisible();
    // Two frames, so that what would move has started
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    expect(await page.evaluate(() => (window as unknown as { moved: string[] }).moved)).toEqual([]);
  });
});
