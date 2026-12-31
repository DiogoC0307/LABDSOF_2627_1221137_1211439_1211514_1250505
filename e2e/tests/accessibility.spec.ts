import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { animationsDone, axeAtBothWidths, dialogReady } from './axe';
import { PEOPLE, signInAsAdmin } from './made-up-admin';
import { SUPERVISOR_TOLD, bell, item, list, openWithNotifications } from './made-up-notifications';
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
  // What opened has the focus: before that, Escape also closes the shift behind it (SCRUM-219)
  await expect(page.locator('.cdk-overlay-container :focus')).toHaveCount(1);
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

/**
 * Pressed with the keyboard, and again while its answer comes: the button has the focus until then, and the answer is
 * asked for once (what was sent is checked by who calls).
 */
async function pressTwice(page: Page, control: Locator, address: string | RegExp | ((url: URL) => boolean)): Promise<void> {
  let answer!: () => void;
  const asked = new Promise<void>((done) => (answer = done));
  await page.route(address, async (route) => {
    if (route.request().method() !== 'GET') {
      await asked;
    }
    await route.fallback();
  });
  await press(page, control);
  await expect(control).toBeDisabled();
  await page.keyboard.press('Enter');
  await expect(control).toBeFocused();
  answer();
}

async function press(page: Page, control: Locator): Promise<void> {
  await control.focus();
  await page.keyboard.press('Enter');
}

/** The words are in one live region, and what has the focus now does not say them again (4.1.3). */
async function saidOnce(page: Page, words: string): Promise<void> {
  await expect(page.locator('output, [role="status"], [role="alert"]').filter({ hasText: words })).toHaveCount(1);
  const focused = await page.evaluate(() => {
    const at = document.activeElement!;
    const described = (at.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    return [at.ariaLabel, at.textContent, ...described].join(' ');
  });
  expect(focused).not.toContain(words);
}

/** After a mouse or a finger the focus is somewhere, and nothing on the screen says where: no ring, no colour of Material's. */
async function noMark(page: Page): Promise<void> {
  await settled(page);
  const marked = await page.evaluate(() => {
    const at = document.activeElement!;
    if (at === document.body) {
      return 'the focus is on nothing';
    }
    return at.matches(':focus-visible, .cdk-keyboard-focused, .cdk-program-focused') ? at.outerHTML.slice(0, 120) : null;
  });
  expect(marked).toBeNull();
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
    await expect(dialog(page).getByRole('status')).toHaveText(/^Asked Filipe Simões\./); // Said, not only shown (4.1.3)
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
    const change = { limit: 'WEEKLY_VOLUNTEER', oldValue: 24, newValue: 30, changedBy: 'Synthetic Admin', changedAt: '2026-12-29T10:05:00Z' };
    await page.route('**/api/v1/hour-limits/history', (route) => route.fulfill({ json: [change] }));
    await page.route('**/api/v1/corps-settings/history', (route) => route.fulfill({ json: [] }));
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
    await expect(page.locator('#settings-history-list > li')).toHaveCount(1);
    await check('Settings, saved, with the history');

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
      await dialogReady(page);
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
    const moved = () =>
      page.evaluate(async () => {
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return (window as unknown as { moved: string[] }).moved;
      });
    expect(await moved()).toEqual([]);

    // Material's switch, which moved for 75 ms (L6)
    await page.evaluate(() => localStorage.clear());
    await signInAsAdmin(page);
    await page.goto('/settings');
    await page.getByRole('switch').click();
    await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    expect(await moved()).toEqual([]);
  });

  test('TC-SCRUM-189-15 with ten unread notifications, the name of the bell has the "9+" that is seen', async ({ page }) => {
    const ten = Array.from({ length: 10 }, (_, n) => ({ ...SUPERVISOR_TOLD[0], id: `told-${n}` }));
    await openWithNotifications(page, 'Synthetic Supervisor', ten);
    await expect(bell(page)).toHaveText(/9\+$/);
    await expect(bell(page)).toHaveAccessibleName('Notifications, 9+ unread');
    expect(await axeAtBothWidths(page, 'ten unread')).toEqual([]);
  });

  test.describe('the focus when the pressed button goes away', () => {
    test.use({ hasTouch: true });

    const swapNow = (over: object) => ({
      id: 'swap-1',
      status: 'PENDING',
      requesterId: 'other',
      requesterName: 'Filipe Simões',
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
      ...over,
    });

    test('TC-SCRUM-189-08 on a shift: the next answer or action, and the title when there is none', async ({ page }) => {
      const sent = await openWeek(page, 'Synthetic Member');
      await shift(page, 'sat').click();
      await pressTwice(page, panel(page).getByRole('button', { name: "I'm coming" }), '**/presence');
      await expect(button(page, 'Ask to swap')).toBeFocused();
      await saidOnce(page, "You said you're coming.");
      expect(sent).toEqual(['sat-3 COMING']);

      await page.unrouteAll();
      await page.evaluate(() => localStorage.clear());
      const marked = await openWeek(page, 'Synthetic Supervisor');
      await shift(page, 'sun').click();
      await panel(page).getByRole('button', { name: /^Filipe Simões/ }).click();
      await pressTwice(page, button(page, /^Mark as coming/), '**/presence');
      const cannot = button(page, /^Mark as can't come/);
      await expect(cannot).toBeFocused();
      await saidOnce(page, 'Filipe Simões is marked as coming.');
      await page.keyboard.press('Enter');
      await dialogReady(page);
      await press(page, page.getByRole('alertdialog').locator('.dialog-destructive'));
      await expect(panel(page).getByRole('heading', { name: '08:00 – 20:00' })).toBeFocused();
      await saidOnce(page, "Filipe Simões is marked as can't come.");
      expect(marked).toEqual(['sun-2 COMING', 'sun-2 CANNOT_COME']);
      await button(page, 'Close shift details').click();

      await button(page, 'Edit schedule').click();
      await shift(page, 'thu').click();
      await panel(page).getByRole('button', { name: /^Crew member Nobody yet/ }).click();
      const assign = panel(page).locator('.btn-assign');
      await expect(assign).toHaveCount(3);
      await press(page, button(page, /^Show \d+ more/));
      await expect(assign.nth(3)).toBeFocused();
      await button(page, 'Close shift details').click();

      await fails(page, '**/api/v1/candidate-checks');
      await shift(page, 'sat').click();
      await panel(page).getByRole('button', { name: /^Driver Nobody yet/ }).click();
      const title = panel(page).locator('#offer-title');
      const again = button(page, /^Check again/);
      for (const how of ['key', 'finger'] as const) {
        // The answer waits until the page has drawn the check: with one that comes before, the button never goes away
        let answer!: () => void;
        const drawn = new Promise<void>((done) => (answer = done));
        await page.route('**/api/v1/candidate-checks', (route) => drawn.then(() => route.fallback()), { times: 1 });
        await (how === 'key' ? press(page, again) : again.tap());
        await expect(panel(page).getByText('Checking who can come…')).toBeVisible();
        await expect(title).toBeFocused();
        answer();
        await expect(again).toBeVisible();
        await expect(title).toBeFocused();
      }
      await noMark(page);
    });

    test('TC-SCRUM-189-09 in the notifications: the reason, "Reject" again, or the notification itself', async ({ page }) => {
      const sent = await openWithNotifications(page, 'Synthetic Member');
      await bell(page).click();
      await pressTwice(page, item(page, 'Can you cover a shift?').getByRole('button', { name: 'Yes, I can' }), '**/accept');
      await expect(page.locator('[data-notification="cover"]')).toBeFocused();
      await saidOnce(page, 'You are covering this shift.');
      expect(sent.filter((each) => each.endsWith('cover-1/accept'))).toHaveLength(1);

      await page.unrouteAll();
      await page.evaluate(() => localStorage.clear());
      await page.setViewportSize(COMPUTER);
      const decided = await openWithNotifications(page, 'Synthetic Supervisor');
      await bell(page).click();
      const swap = item(page, 'Approve swap?');
      const reject = swap.locator('.reject');
      const cancel = swap.getByRole('button', { name: 'Cancel' });
      for (const how of ['tap', 'click'] as const) {
        await reject[how](); // Not to the reason, which would open the keyboard of the phone
        await expect(page.locator('[data-notification="approve-swap"]')).toBeFocused();
        await noMark(page);
        await cancel[how]();
        await expect(reject).toBeFocused();
        await noMark(page);
      }
      await press(page, reject);
      await expect(swap.getByLabel('Reason (required)')).toBeFocused();
      await press(page, cancel);
      await expect(reject).toBeFocused();
      await reject.click();
      await swap.getByLabel('Reason (required)').fill('Synthetic reason');
      await pressTwice(page, swap.locator('.send-reject'), '**/reject');
      await expect(page.locator('[data-notification="approve-swap"]')).toBeFocused();
      expect(decided.filter((each) => each.includes('/reject'))).toHaveLength(1);

      // On a computer too there is always something to press, with none and when they do not load (L3)
      await fails(page, '**/api/v1/notifications');
      await page.reload();
      await bell(page).click();
      await press(page, list(page).getByRole('button', { name: 'Try again' }));
      await expect(list(page).getByRole('heading', { name: 'Notifications' })).toBeFocused();
      await page.unroute('**/api/v1/notifications');
      await answers(page, '**/api/v1/notifications', []);
      await page.reload();
      await bell(page).click();
      await expect(page.getByText("You're all caught up")).toBeVisible();
      const close = list(page).getByRole('button', { name: 'Close notifications' });
      for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        await expect(close).toBeFocused();
      }
      await page.keyboard.press('Enter');
      await expect(bell(page)).toBeFocused();
    });

    test('TC-SCRUM-189-10 in a swap: the title of the dialog', async ({ page }) => {
      const sent = await openWithNotifications(page, 'Synthetic Member');
      const title = dialog(page).getByRole('heading', { name: 'Swap a shift' });
      const opened = async () => {
        await expect(title).toBeVisible();
        await dialogReady(page);
      };
      await shift(page, 'sat').click();
      await button(page, 'Ask to swap').click();
      await opened();
      await pressTwice(page, dialog(page).getByRole('button', { name: /^Ask Filipe Simões/ }), '**/api/v1/swaps');
      await expect(title).toBeFocused();
      await saidOnce(page, 'Asked Filipe Simões.');
      expect(sent.filter((each) => each.startsWith('POST swaps'))).toHaveLength(1);
      await page.keyboard.press('Escape');
      await button(page, 'Close shift details').click();

      await bell(page).click();
      const asked = item(page, 'Swap with Filipe Simões?').getByRole('button').first();
      await asked.click();
      await opened();
      await pressTwice(page, dialog(page).getByRole('button', { name: 'Accept' }), '**/accept');
      await expect(title).toBeFocused();
      await saidOnce(page, 'Done');
      expect(sent.filter((each) => each.endsWith('/accept'))).toHaveLength(1);
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);

      const me = await page.evaluate(() => (JSON.parse(localStorage.getItem('escala.session')!) as { memberId: string }).memberId);
      const swap = item(page, /Swap with/).getByRole('button').first();
      await answers(page, '**/api/v1/swaps/swap-1', swapNow({ colleagueId: me }));
      await answers(page, '**/swap-1/decline', swapNow({ colleagueId: me, status: 'DECLINED' }));
      await swap.click();
      await opened();
      await dialog(page).getByRole('button', { name: 'Decline' }).click();
      await expect(dialog(page).getByRole('status')).toHaveText('Declined');
      await expect(title).toBeFocused();
      await noMark(page);
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);

      await answers(page, '**/api/v1/swaps/swap-1', swapNow({ requesterId: me, requesterSlotId: 'sat-3', status: 'DECLINED' }));
      await swap.click();
      await opened();
      await press(page, button(page, 'Ask someone else'));
      await expect(dialog(page).getByRole('button', { name: /^Ask Filipe Simões/ })).toBeVisible();
      await expect(title).toBeFocused();
    });

    test('TC-SCRUM-189-11 when I can\'t: the dates that were saved, or "Save" when they were not', async ({ page }) => {
      const saved: object[] = [];
      await page.route('**/api/v1/unavailabilities', (route) => {
        if (route.request().method() === 'GET') {
          return route.fulfill({ json: saved });
        }
        saved.push({ id: `u${saved.length}`, ...(route.request().postDataJSON() as object) });
        return route.fulfill({ status: 201, json: saved.at(-1) });
      });
      await answers(page, '**/api/v1/unavailability-messages/settings', { aiEnabled: true });
      await openWeek(page, 'Synthetic Member');
      await page.goto('/unavailability');
      const dates = page.getByRole('heading', { name: "Dates I can't serve" });
      const save = button(page, 'Save');
      const fill = async (day: string) => {
        await page.getByLabel('First day').fill(day);
        await page.getByLabel('Last day').fill(day);
      };
      await button(page, 'Pick the dates myself').click();
      await fill('2031-02-02');
      await pressTwice(page, save, '**/api/v1/unavailabilities');
      await expect(dates).toBeFocused();
      expect(saved).toHaveLength(1);
      await fill('2031-02-03');
      await save.click();
      await expect(page.locator('.periods li')).toHaveCount(2);
      await noMark(page);
      await fill('2031-02-04');
      await page.route('**/api/v1/unavailabilities', (route) => route.fulfill({ status: 503, body: '' }), { times: 1 });
      await press(page, save);
      await saidOnce(page, 'The dates were not saved.');
      await expect(save).toBeFocused();

      const message = { id: 'm1', status: 'PROPOSED', method: 'MODEL', periods: [{ startDate: '2031-02-05', endDate: '2031-02-05' }] };
      const posted: string[] = [];
      page.on('request', (request) => {
        if (request.method() === 'POST') {
          posted.push(request.url().split('/api/v1/')[1]);
        }
      });
      await answers(page, /unavailability-messages$/, { ...message, status: 'PENDING', periods: [] });
      await answers(page, /unavailability-messages\/m1$/, message);
      await answers(page, /unavailability-messages\/m1\/confirm$/, {});
      await page.getByLabel("When can't you serve?").fill('não posso dia 5');
      await pressTwice(page, button(page, 'Send'), /unavailability-messages$/);
      await expect(page.locator('.proposal')).toBeFocused();
      await pressTwice(page, button(page, 'Yes, save it'), /confirm$/);
      await expect(dates).toBeFocused();
      expect(posted).toEqual(['unavailability-messages', 'unavailability-messages/m1/confirm']);
    });

    test('TC-SCRUM-189-12 editing the week: the button in its place, or the week; and room for the ring in "Add shift"', async ({ page }) => {
      await openWeek(page, 'Synthetic Supervisor');
      const edit = button(page, 'Edit schedule');
      const stop = button(page, 'Stop editing');
      await edit.tap();
      await expect(stop).toBeFocused();
      await noMark(page);
      await press(page, stop);
      await expect(edit).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(stop).toBeFocused();
      await shift(page, 'sat').click();
      await button(page, 'Edit times and places').click();
      await panel(page).getByRole('button', { name: 'Crew chief', exact: true }).click(); // No crew chief needed: a change
      await button(page, 'Close shift details').click();
      await expect(shift(page, 'sat')).toBeFocused(); // Before "Discard" is pressed: it comes after the panel is gone
      await press(page, button(page, 'Discard'));
      await expect(edit).toBeFocused();

      // In a later week there is nothing in the place of "Discard"
      await button(page, 'Next week').click();
      await page.locator('.add-first').click();
      await dialogReady(page);
      await dialog(page).getByRole('button', { name: 'Driver', exact: true }).click();
      await dialog(page).getByLabel('Driver requires TAS').check();
      const box = dialog(page).getByLabel('Driver with TAS');
      await expect(box).toBeVisible();
      await dialog(page).getByLabel('Driver requires TAS').focus();
      await page.keyboard.press('Tab');
      await expect(box).toBeFocused();
      // The ring is 4 px around the box: whole over the buttons of the dialog (L9)
      const room = await box.evaluate(
        (each) => each.closest('mat-dialog-content')!.getBoundingClientRect().bottom - each.getBoundingClientRect().bottom,
      );
      expect(room).toBeGreaterThanOrEqual(4);
      await button(page, 'Create shift').click();
      await button(page, 'Close shift details').click();
      await expect(page.locator('[data-shift-id]').last()).toBeFocused();
      await press(page, button(page, 'Discard'));
      await expect(page.locator('.week-grid')).toBeFocused();
    });

    /** The supervisor's week with one change to publish. Returns "Publish", and how to send the week with the keyboard. */
    async function oneChange(page: Page, answer: (route: Route) => Promise<void>) {
      await openWeek(page, 'Synthetic Supervisor');
      await button(page, 'Edit schedule').click();
      await shift(page, 'sat').click();
      await button(page, 'Edit times and places').click();
      await panel(page).getByRole('button', { name: 'Crew chief', exact: true }).click(); // No crew chief needed
      await button(page, 'Close shift details').click();
      await expect(shift(page, 'sat')).toBeFocused();
      await page.route('**/api/v1/schedule-publications', answer);
      const publish = page.locator('.btn-publish');
      const resize = async (size: typeof PHONE) => {
        await page.setViewportSize(size);
        await expect(publish).toHaveText(size === PHONE ? 'Publish' : 'Publish schedule'); // It is another button there
      };
      const confirm = dialog(page).getByRole('button', { name: 'Publish', exact: true });
      const send = async () => {
        await press(page, publish);
        await expect(dialog(page).getByRole('button', { name: 'Cancel' })).toBeFocused(); // The dialog is ready
        await press(page, confirm);
      };
      return { publish, confirm, send, resize };
    }
    const answered = (status: string, ...conflicts: object[]) => ({ json: { id: 'p1', week: '2026-W52', status, conflicts } });
    /** An answer that comes at once leaves the focus in its place now and then, by chance. */
    const later = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const sunday = { shiftKey: 'sun', shiftId: 'sun', dutyDate: '2026-12-27' };

    test('TC-SCRUM-216-01 closing "The week changed while you were editing": "Publish"', async ({ page }) => {
      const onShift = [{ role: 'DRIVER', memberId: 'm-tiago-vaz', memberName: 'Tiago Vaz' }];
      const { publish, send, resize } = await oneChange(page, async (route) => {
        await later(60);
        return route.fulfill(answered('BLOCKED', { type: 'SHIFT_CHANGED', ...sunday, onShift }));
      });
      for (const size of [PHONE, COMPUTER]) {
        await resize(size);
        await send();
        await expect(page.getByRole('alertdialog', { name: 'The week changed while you were editing' })).toBeVisible();
        await dialogReady(page);
        await press(page, button(page, 'Back to the schedule'));
        await expect(dialog(page)).toHaveCount(0);
        await expect(publish).toBeFocused();
      }
    });

    test('TC-SCRUM-216-02 closing the conflicts, or when publishing fails: "Publish", 24 times in a row', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' }); // With the dialogs moving, 24 times take 10 s more
      let round = 0;
      const conflicts = () => round % 2 === 0;
      const { publish, send, resize } = await oneChange(page, async (route) => {
        await later([0, 20, 60][Math.floor(round / 2) % 3]);
        return route.fulfill(conflicts() ? answered('BLOCKED', { type: 'EMPTY_SHIFT', ...sunday }) : { status: 503, body: '' });
      });
      const lost: string[] = [];
      for (; round < 24; round++) {
        if (round % 12 === 0) {
          await resize(round === 0 ? PHONE : COMPUTER);
        }
        const answer = page.waitForResponse('**/api/v1/schedule-publications');
        await send();
        await answer;
        if (conflicts()) {
          await expect(page.getByRole('alertdialog', { name: 'The schedule has conflicts' })).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(dialog(page)).toHaveCount(0);
        } else {
          await expect(publish).toBeEnabled();
        }
        // The browser takes the focus from a button that is off when it draws the page again
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        if (!(await publish.evaluate((each) => each === document.activeElement))) {
          lost.push(`${round + 1}: ${conflicts() ? 'conflicts' : 'failed'}`);
        }
      }
      expect(lost).toEqual([]);
    });

    test('TC-SCRUM-216-03 while it publishes: it says so, does nothing when pressed, and is sent once', async ({ page }) => {
      let sent = 0;
      let answer!: () => void;
      const asked = new Promise<void>((done) => (answer = done));
      const { send } = await oneChange(page, async (route) => {
        sent++;
        await asked;
        return route.fulfill(answered('PUBLISHED'));
      });
      await send();
      const busy = button(page, 'Publishing…');
      await expect(busy).toHaveAttribute('aria-disabled', 'true');
      await expect(busy).toBeFocused();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Space');
      await settled(page);
      await expect(dialog(page)).toHaveCount(0);
      await expect(busy).toBeFocused();
      answer();
      await expect(page.locator('.week-status')).toHaveText('Published');
      await expect(button(page, 'Edit schedule')).toBeFocused(); // "Publish" is gone on a phone
      expect(sent).toBe(1);
    });

    test('TC-SCRUM-216-04 publishing with a finger or a mouse: nothing on the screen says where the focus is', async ({ page }) => {
      const { publish, confirm, resize } = await oneChange(page, async (route) => {
        await later(60);
        return route.fulfill({ status: 503, body: '' });
      });
      for (const [size, act] of [[PHONE, 'tap'], [COMPUTER, 'click']] as const) {
        await resize(size);
        await publish[act]();
        await dialogReady(page);
        await confirm[act]();
        await expect(dialog(page)).toHaveCount(0);
        await expect(publish).toBeEnabled();
        await expect(publish).toBeFocused();
        await noMark(page);
      }
    });

    test('TC-SCRUM-182-40, 42 Members and Settings with the keyboard only: the focus is never lost, and who was added is said', async ({
      page,
    }) => {
      await signInAsAdmin(page);
      await page.route(`**/api/v1/members/${PEOPLE[1].id}`, (route) => route.fulfill({ json: PEOPLE[1] }));
      await answers(page, '**/api/v1/certification-types', [{ code: 'TAS', name: 'Tripulante de Ambulância de Socorro' }]);
      let asked = 0;
      await page.route(
        (url) => url.pathname === '/api/v1/members',
        async (route) => {
          if (route.request().method() === 'POST' && ++asked === 1) {
            return route.fulfill({ status: 503, body: '' });
          }
          return route.fallback();
        },
      );

      // Straight to the form: the files of the list come only after "Save member", and its message is not lost with them
      await page.goto('/members/new');
      await expect(page.getByLabel('Name', { exact: true })).toBeVisible();
      await tabTo(page, page.getByLabel('Name', { exact: true }));
      await page.keyboard.type('Demo Newcomer');
      await tabTo(page, page.getByLabel('Professional or volunteer'));
      await page.keyboard.type('Vol');
      for (const what of ['licence', 'certification']) {
        const add = button(page, `Add ${what}`);
        await tabTo(page, add);
        await page.keyboard.press('Enter');
        await press(page, button(page, `Remove ${what} 1`));
        await expect(button(page, `Remove ${what} 1`)).toHaveCount(0);
        await expect(add).toBeFocused();
      }
      const save = button(page, 'Save member');
      await pressTwice(page, save, (url) => url.pathname === '/api/v1/members');
      await expect(page.getByRole('alert').filter({ hasText: 'The member was not saved. Try again.' })).toBeVisible();
      await expect(save).toBeFocused();
      expect(asked).toBe(1);
      await page.keyboard.press('Enter');
      const said = page.getByText('Demo Newcomer was added.');
      await expect(said).toBeFocused();
      await expect(said).toBeInViewport();
      await tabTo(page, page.getByRole('link', { name: /^Bruno Lopes/ }));
      await tabTo(page, page.getByLabel('Search by name'));
      await page.keyboard.type('bruno');
      await tabTo(page, button(page, /^Bruno Lopes/));
      await page.keyboard.press('Enter');
      await tabTo(page, page.getByRole('link', { name: 'Edit Bruno Lopes' }));
      await page.keyboard.press('Enter');
      await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Bruno Lopes');

      await page.goto('/settings');
      const approval = page.getByRole('switch');
      await expect(approval).toBeVisible();
      await tabTo(page, approval);
      await page.keyboard.press('Space');
      await expect(approval).toHaveAttribute('aria-checked', 'false');
      await page.keyboard.press('Space');
      await tabTo(page, button(page, 'Add role'));
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem', { name: 'Commander' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(button(page, 'Remove Commander')).toBeVisible();
      await expect(button(page, 'Add role')).toBeFocused();
      const changes = button(page, 'Save changes');
      await pressTwice(page, changes, '**/api/v1/corps-settings');
      await saidOnce(page, 'Saved.');
      await expect(changes).toBeFocused();
    });

    test('TC-SCRUM-189-13 in and out of the app, and in My Shifts: the title or what is shown now', async ({ page }) => {
      await openWeek(page, 'Synthetic Member');
      let asked = 0;
      await page.route('**/cover-balance', (route) => route.fulfill({ status: 503, body: '' }).then(() => asked++));
      const hide = button(page, 'Hide');
      await pressTwice(page, hide, '**/cover-balance');
      await saidOnce(page, 'Could not save. Try again.');
      await expect(hide).toBeFocused();
      expect(asked).toBe(1);
      await button(page, 'Next week').click();
      await press(page, button(page, 'See the weekly schedule'));
      await expect(page.locator('.week-grid')).toBeFocused();

      await page.locator('app-account-menu button').first().click();
      await press(page, button(page, 'Sign out'));
      await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeFocused();
      const me = page.getByRole('button', { name: /^Synthetic Member/ });
      await press(page, me);
      await expect(page.getByRole('heading', { level: 1, name: 'Schedule' })).toBeFocused();
      await page.locator('app-account-menu button').first().click();
      await button(page, 'Sign out').click();
      await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeFocused();
      await noMark(page);
      await me.tap();
      await expect(page.getByRole('heading', { level: 1, name: 'Schedule' })).toBeFocused();
      await noMark(page);
    });
  });
});
