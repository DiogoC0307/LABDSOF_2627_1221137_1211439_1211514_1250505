import { expect, test, type Locator, type Page } from '@playwright/test';
import { axe } from './axe';
import { signIn } from './sign-in';

/**
 * "When I can't", Members and the member form on a phone (SCRUM-185). What these pages ask escala-api is answered here,
 * with made-up people and dates: the pages have the same content on every stack, AI is on or off as each test needs, and
 * nothing is saved.
 */
const PHONE = { width: 360, height: 740 };
const COMPUTER = { width: 1280, height: 900 };

const MESSAGE = 'não posso sábado de manhã';
const SATURDAY = { startDate: '2031-01-04', endDate: '2031-01-04', startTime: '08:00', endTime: '14:00' };
const SAVED = [
  { id: 'u1', startsAt: '2031-01-11T08:00:00Z', endsAt: '2031-01-11T14:00:00Z', source: 'FORM' },
  { id: 'u2', startsAt: '2031-01-18T00:00:00Z', endsAt: '2031-01-20T00:00:00Z', source: 'FORM' },
];

const LICENCES = ['B', 'C1', 'C', 'C1E', 'CE'].map((licenceClass) => ({ licenceClass, expiresOn: '2031-06-30' }));
const TYPES = [
  { code: 'TAS', name: 'Tripulante de Ambulância de Socorro' },
  { code: 'TAT', name: 'Tripulante de Ambulância de Transporte' },
];
const EVERYTHING = {
  id: '18500000-0000-4000-8000-000000000001',
  fullName: 'Synthetic '.repeat(12), // 120 letters with the last space
  accessRole: 'SUPERVISOR',
  active: true,
  rank: 'FIREFIGHTER_3RD_CLASS',
  serviceType: 'PROFESSIONAL',
  rosterStatus: 'HONORARY_ROSTER',
  withinAgeLimit: true,
  contact: `${'a'.repeat(107)}@example.test`,
  functions: ['CREW_CHIEF', 'DRIVER', 'CREW_MEMBER'],
  licences: LICENCES,
  certifications: TYPES.map(({ code, name }) => ({ type: code, name, issuedOn: '2026-01-01', expiresOn: '2031-06-30' })),
};
const NOTHING_ELSE = { ...EVERYTHING, contact: undefined, functions: [], licences: [], certifications: [] };
const PEOPLE = [
  { ...EVERYTHING, fullName: 'Synthetic Simões' },
  { ...NOTHING_ELSE, id: '18500000-0000-4000-8000-000000000002', fullName: 'Synthetic Lopes', functions: ['DRIVER'] },
  { ...NOTHING_ELSE, id: '18500000-0000-4000-8000-000000000003', fullName: 'Synthetic Antunes', rank: null },
];

/** An API code of a rank, function, roster, role, service type or weekday, anywhere in the page's text or lists. */
const CODES =
  /[A-Z]_[A-Z]|\b(CADET|TRAINEE|CHIEF|OFFICER|COMMANDER|DRIVER|MEMBER|SUPERVISOR|ADMIN|PROFESSIONAL|VOLUNTEER|MON|TUE|WED|THU|FRI|SAT|SUN)\b/;

/** What the page is answered: AI on or off, what a text is read as (null: still being read), and the saved periods. */
interface Answers {
  ai: boolean;
  reads?: object[] | null;
  saved?: object[];
}

/** The member's page, signed in, with these answers. Returns the writes it asks for, as they happen. */
async function openWhenICant(page: Page, { ai, reads = [SATURDAY], saved = SAVED }: Answers): Promise<string[]> {
  const sent: string[] = [];
  const view = { id: '18500000-0000-4000-8000-0000000000aa', referenceDate: '2031-01-02', method: 'MODEL' };
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/api/v1/unavailabilit')) {
      sent.push(`${request.method()} ${new URL(request.url()).pathname.split('/').slice(3).join('/')}`);
    }
  });
  await page.route('**/api/v1/unavailabilities', (route) => route.fulfill({ json: saved }));
  await page.route('**/api/v1/unavailability-messages/**', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { ...view, status: reads ? 'PROPOSED' : 'PENDING', periods: reads ?? [] } })
      : route.fulfill(route.request().url().endsWith('/confirm') ? { json: [] } : { status: 204 }),
  );
  await page.route('**/api/v1/unavailability-messages/settings', (route) => route.fulfill({ json: { aiEnabled: ai } }));
  await page.route('**/api/v1/unavailability-messages', (route) =>
    route.fulfill({ status: 202, json: { ...view, status: 'PENDING', periods: [] } }),
  );
  await signIn(page, 'Synthetic Member');
  await page.goto('/unavailability');
  await expect(saved.length > 0 ? page.locator('.periods li') : page.getByText('No dates yet.')).toHaveCount(saved.length || 1);
  await expect(ai ? page.getByLabel("When can't you serve?") : page.getByLabel('First day')).toBeVisible();
  return sent;
}

async function openMembers(page: Page, people: object[] = PEOPLE): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/v1/members',
    (route) => route.fulfill({ json: people }),
  );
  await page.route(`**/api/v1/members/${EVERYTHING.id}`, (route) => route.fulfill({ json: people[0] }));
  await page.route('**/api/v1/certification-types', (route) => route.fulfill({ json: TYPES }));
  await signIn(page, 'Synthetic Admin');
  await page.goto('/members');
  await expect(page.locator('[data-member-id]')).toHaveCount(people.length);
}

/** The form with a licence and a certification, not filled in, after "Save member". */
async function openFormWithErrors(page: Page): Promise<void> {
  await page.goto('/members/new');
  await page.getByRole('button', { name: 'Add licence' }).click();
  await page.getByRole('button', { name: 'Add certification' }).click();
  await page.getByRole('button', { name: 'Save member' }).click();
  await expect(page.getByText('Enter the name.')).toBeVisible();
}

const wider = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const top = async (part: Locator) => (await part.boundingBox())!.y;

/** The page's text and the options of its lists. */
const words = (page: Page) =>
  page.locator('main').evaluate((main) => {
    const options = Array.from(main.querySelectorAll('option'), (option) => option.textContent);
    return [(main as HTMLElement).innerText, ...options].join('\n');
  });

/** The controls of the page under 44 px, a checkbox with its label. */
const small = (page: Page) =>
  page.locator('main :is(button, a[href], input, select, textarea):visible').evaluateAll((controls) =>
    controls
      .map((control) => ((control as HTMLInputElement).type === 'checkbox' ? control.closest('label')! : control))
      .filter((control) => control.getBoundingClientRect().height < 44 || control.getBoundingClientRect().width < 44)
      .map((control) => control.outerHTML.slice(0, 120)),
  );

/**
 * The parts of the page whose text is wider than their box, or out of the screen. Of a Material button, its label: the
 * layers it draws its focus and touches on are wider than the button.
 */
const cut = (page: Page) =>
  page.locator('main *:visible').evaluateAll((parts) =>
    parts
      .filter((part) => {
        const box = part.getBoundingClientRect();
        const tooWide = part.clientWidth > 1 && part.scrollWidth > part.clientWidth && !part.matches('select, .sr-only, .mat-mdc-button-base');
        return tooWide || box.left < 0 || box.right > window.innerWidth;
      })
      .map((part) => part.outerHTML.slice(0, 120)),
  );

test.describe("When I can't, Members and the member form on a phone (SCRUM-185)", () => {
  test.use({ actionTimeout: 15_000, viewport: PHONE });

  test('TC-SCRUM-185-01 with AI on the message is first and "Pick the dates myself" opens the form', async ({ page }) => {
    await openWhenICant(page, { ai: true });
    const form = page.getByRole('form', { name: 'Unavailability' });
    const byHand = page.getByRole('button', { name: 'Pick the dates myself' });
    await expect(form).toHaveCount(0);
    expect(await top(page.getByLabel("When can't you serve?"))).toBeLessThan(await top(byHand));
    expect(await top(byHand)).toBeLessThan(await top(page.locator('.periods')));

    await byHand.click();
    await expect(form).toBeVisible();
    await expect(page.getByLabel('First day')).toBeFocused();
  });

  test('TC-SCRUM-185-01 with AI off there is only the form', async ({ page }) => {
    await openWhenICant(page, { ai: false });
    await expect(page.getByRole('form', { name: 'Unavailability' })).toBeVisible();
    await expect(page.getByRole('textbox', { name: "When can't you serve?" })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pick the dates myself' })).toHaveCount(0);
  });

  test('TC-SCRUM-185-02 with the keyboard only: a proposal in words, written again, changed, and saved only at the end', async ({
    page,
  }) => {
    const sent = await openWhenICant(page, { ai: true });
    const text = page.getByLabel("When can't you serve?");
    const proposal = page.getByRole('group', { name: 'Is this right?' });
    await text.focus();
    await page.keyboard.type(MESSAGE);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');

    await expect(proposal).toBeFocused();
    await expect(proposal).toContainText('Read automatically');
    await expect(proposal.locator('.when')).toHaveText('Saturday 4 January 2031 08:00 – 14:00', { useInnerText: true });
    await expect(text).toHaveValue(MESSAGE);
    expect(await words(page)).not.toMatch(CODES);
    expect(sent).toEqual(['POST unavailability-messages']);

    await tabTo(page, proposal.getByRole('button', { name: 'Write again' }));
    await page.keyboard.press('Enter');
    await expect(proposal).toHaveCount(0);
    await expect(text).toBeFocused();
    await expect(text).toHaveValue(MESSAGE);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(proposal).toBeFocused();

    await tabTo(page, proposal.getByRole('button', { name: 'Change dates' }));
    await page.keyboard.press('Enter');
    await expect(proposal.getByLabel('First day')).toBeFocused();
    await tabTo(page, proposal.getByLabel('Saturday'));
    await page.keyboard.press('Space');
    await expect(proposal.getByLabel('Saturday')).toBeChecked();
    expect(sent.filter((each) => each.endsWith('/confirm'))).toEqual([]);

    await tabTo(page, proposal.getByRole('button', { name: 'Yes, save it' }));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: "Dates I can't serve" })).toBeFocused();
    await expect(text).toHaveValue('');
    expect(sent.filter((each) => each.endsWith('/confirm'))).toHaveLength(1);
  });

  test('TC-SCRUM-185-03 Members with the keyboard only: search, filter, open a member and edit; no code on the page', async ({
    page,
  }) => {
    await openMembers(page);
    await page.getByLabel('Search by name').focus();
    await page.keyboard.type('simoes');
    await expect(page.locator('[data-member-id]')).toHaveCount(1);
    await expect(page.getByRole('status')).toHaveText('1 of 3 members');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Delete');

    await tabTo(page, page.getByRole('button', { name: 'Drivers' }));
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-member-id]')).toHaveCount(2);

    const row = page.getByRole('button', { name: /Synthetic Simões/ });
    await tabTo(page, row);
    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('Firefighter, 3rd class')).toBeVisible();
    expect(await words(page)).not.toMatch(CODES);

    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Edit Synthetic Simões' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Name')).toHaveValue('Synthetic Simões');
    expect(await words(page)).not.toMatch(CODES);
  });

  test('TC-SCRUM-185-04 the form: one height, 44 px or more, functions by keyboard, each problem under its field', async ({
    page,
  }) => {
    await openMembers(page);
    await openFormWithErrors(page);
    const heights = await page
      .locator('form select, form input:not([type="checkbox"])')
      .evaluateAll((fields) => fields.map((field) => field.getBoundingClientRect().height));
    expect(new Set(heights).size, `one height: ${heights.join(', ')}`).toBe(1);
    expect(heights[0]).toBeGreaterThanOrEqual(48);
    expect(await small(page)).toEqual([]);

    const name = page.getByLabel('Name');
    await expect(name).toBeFocused();
    await expect(name).toHaveAccessibleDescription('Enter the name.');
    const invalid = page.locator('[aria-invalid="true"]');
    await expect(invalid).toHaveCount(5);
    for (const field of await invalid.all()) {
      const box = (await field.boundingBox())!;
      const problem = page.locator(`[id="${await field.getAttribute('aria-describedby')}"]`);
      expect(Math.abs((await top(problem)) - box.y - box.height), 'px from the field').toBeLessThan(40);
    }

    const driver = page.getByRole('checkbox', { name: 'Driver' });
    await driver.focus();
    await page.keyboard.press('Space');
    await expect(driver).toBeChecked();
  });

  for (const [what, fullName] of [
    ['words', EVERYTHING.fullName.trim().padEnd(120, 'x')],
    ['one word', 'M'.repeat(120)],
  ]) {
    test(`TC-SCRUM-185-05 at 320 px a name of 120 letters (${what}) and a member with everything: nothing cut, no sideways scroll`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await openMembers(page, [{ ...EVERYTHING, fullName }]);
      await page.locator('button.member').click();
      await expect(page.locator('.licence')).toHaveCount(5);
      await expect(page.locator('.certification')).toHaveCount(2);
      expect(await wider(page)).toBe(0);
      expect(await cut(page)).toEqual([]);

      await page.locator('a.edit').click();
      await expect(page.getByLabel('Certification 2 expires on')).toHaveValue('2031-06-30');
      expect(await wider(page)).toBe(0);
      // the name goes on inside its box, as in any text box
      expect((await cut(page)).filter((part) => !part.startsWith('<input'))).toEqual([]);
    });
  }

  for (const viewport of [PHONE, COMPUTER]) {
    test(`TC-SCRUM-185-06 axe finds nothing serious or critical in any state of "When I can't" at ${viewport.width} px (RNF10)`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const found: string[] = [];
      const check = async (state: string) => found.push(...(await axe(page, state)));

      await openWhenICant(page, { ai: false });
      await check('AI off');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByText('Choose the first day.')).toBeVisible();
      await check('form with errors');

      await page.unrouteAll();
      await openAgain(page, { ai: true });
      await check('AI on');
      await page.getByLabel("When can't you serve?").fill(MESSAGE);
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByText('Is this right?')).toBeVisible();
      await check('proposal');
      await page.getByRole('button', { name: 'Change dates' }).click();
      await page.getByLabel('Last day').fill('');
      await page.getByRole('button', { name: 'Yes, save it' }).click();
      await expect(page.getByText('Fill in this field.')).toBeVisible();
      await check('changing the dates, with an error');

      await page.unrouteAll();
      await openAgain(page, { ai: true, reads: [] });
      await page.getByLabel("When can't you serve?").fill('bom dia a todos');
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByText('No dates found in your message.')).toBeVisible();
      await check('no dates found');

      await page.unrouteAll();
      await openAgain(page, { ai: true, reads: null, saved: [] });
      await check('no dates yet');
      await page.getByLabel("When can't you serve?").fill(MESSAGE);
      await page.getByRole('button', { name: 'Send' }).click();
      await expect(page.getByText('Reading…')).toBeVisible();
      await check('reading');
      await expect(page.getByText('This is taking too long.')).toBeVisible({ timeout: 15_000 });
      await check('too long');
      expect(found).toEqual([]);
    });

    test(`TC-SCRUM-185-06 axe finds nothing serious or critical in any state of Members and the form at ${viewport.width} px (RNF10)`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const found: string[] = [];
      const check = async (state: string) => found.push(...(await axe(page, state)));

      await openMembers(page);
      await check('Members');
      await page.getByRole('button', { name: /Synthetic Simões/ }).click();
      await check('a member open');
      await page.getByLabel('Search by name').fill('nobody');
      await expect(page.getByText('No members match.')).toBeVisible();
      await check('nobody found');
      await openFormWithErrors(page);
      await check('form with errors');
      await page.goto(`/members/${EVERYTHING.id}/edit`);
      await expect(page.getByLabel('Certification 2 expires on')).toHaveValue('2031-06-30');
      await check('editing a member with everything');

      await page.unrouteAll();
      await page.evaluate(() => localStorage.clear());
      await openMembers(page, []);
      await expect(page.getByText('No members yet.')).toBeVisible();
      await check('no members yet');
      expect(found).toEqual([]);
    });
  }
});

/** The same page with other answers, for a member already signed in: signs in again from the start. */
async function openAgain(page: Page, answers: Answers): Promise<void> {
  await page.evaluate(() => localStorage.clear());
  await openWhenICant(page, answers);
}

/** Tab until the control has the focus, as with no mouse; fails when it can't be reached. */
async function tabTo(page: Page, control: Locator): Promise<void> {
  for (let presses = 0; presses < 40; presses++) {
    if (await control.evaluate((element) => element === document.activeElement)) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  await expect(control, 'reached with Tab').toBeFocused();
}
