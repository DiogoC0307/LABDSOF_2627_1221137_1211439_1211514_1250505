import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

/**
 * The principal journey (SCRUM-100, §7.2.2 row 10), in a browser against the Compose stack, with synthetic data only.
 *
 * The supervisor builds a week, assigns a member and publishes; the eligibility rules in elegibilidade-worker check
 * the assignment; the member is told "Schedule published" and sees their shift on the published week. The member then
 * says they can't come; the worker checks who else is free and qualified, a colleague is asked and accepts, and the
 * shift shows the colleague.
 *
 * Each run registers its own member and colleague, named after the CI run, and uses a week no earlier run used, so a
 * run stopped halfway leaves nothing that the next run picks up by mistake. The worker's answers are waited for with
 * expect.poll or toPass and an explicit timeout, never with a fixed wait.
 */

const RUN = process.env['GITHUB_RUN_ID'] ?? `local-${Date.now()}`;
const MEMBER = `E2E Member ${RUN}`;
/** Free and qualified for the shift: a crew member with no other shift and no unavailability. */
const COLLEAGUE = `E2E Colleague ${RUN}`;
const ROLE = 'Crew member';
/** The member's own shift in the week: the PWA says which role they have on it (SCRUM-67). */
const MY_SHIFT = new RegExp(`^Saturday .*, 1 of 1 firefighter, you are ${ROLE}$`);

/** The worker evaluates in seconds; the PWA itself gives up following a publication after 60 s. */
const WORKER_ANSWER = 60_000;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The Saturday of the week `ahead` weeks from this one, as the corps sees it in Lisbon, worked out here and not taken
 * from the PWA: "Saturday 12 December" (the shift panel) and "Sat 12" (the day's column).
 */
function saturdayOf(ahead: number): { long: string; short: string } {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [year, month, day] = today.split('-').map(Number);
  const date = Date.UTC(year, month - 1, day);
  const monday = date - ((new Date(date).getUTCDay() + 6) % 7) * DAY_MS;
  const saturday = new Date(monday + (7 * ahead + 5) * DAY_MS);
  const words = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(saturday).replace(',', '');
  return {
    long: words({ weekday: 'long', day: 'numeric', month: 'long' }),
    short: words({ weekday: 'short', day: 'numeric' }),
  };
}

function startsWith(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
}

/** Signs in with the simulated sign-in screen, as a person does. */
async function signIn(page: Page, fullName: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: startsWith(fullName) }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

/** Shows the week `ahead` weeks from this one, waiting for each week's piquetes. */
async function showWeek(page: Page, ahead: number): Promise<void> {
  for (let week = 1; week <= ahead; week++) {
    const loaded = page.waitForResponse((response) => response.url().includes('/api/v1/piquetes?week=') && response.ok());
    await page.getByRole('button', { name: 'Next week', exact: true }).click();
    await loaded;
  }
}

/** The admin registers a member of this run through the API: active roster, crew member, no contact. */
async function registerMember(request: APIRequestContext, fullName: string): Promise<void> {
  const users = await request.get('/api/v1/auth/mock-users');
  expect(users.ok()).toBe(true);
  const admin = ((await users.json()) as { id: string; fullName: string }[]).find(
    (user) => user.fullName === 'Synthetic Admin',
  );
  expect(admin, 'the seeded Synthetic Admin').toBeDefined();
  const signIn = await request.post('/api/v1/auth/mock-sign-in', { data: { memberId: admin!.id } });
  expect(signIn.ok()).toBe(true);
  const { token } = (await signIn.json()) as { token: string };

  const created = await request.post('/api/v1/members', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      fullName,
      rank: 'FIREFIGHTER_3RD_CLASS',
      serviceType: 'PROFESSIONAL',
      rosterStatus: 'ACTIVE_ROSTER',
      withinAgeLimit: true,
      contact: null,
      functions: ['CREW_MEMBER'],
      licences: [],
      certifications: [],
    },
  });
  expect(created.status(), await created.text()).toBe(201);
}

test.describe.serial('Principal journey (SCRUM-100)', () => {
  let publicationId = '';
  // How many weeks from this one the week of this run is: TC-01 finds it, TC-03, TC-04 and TC-06 go back to it
  let ahead = 0;

  test.beforeAll(async ({ request }) => {
    await registerMember(request, MEMBER);
    await registerMember(request, COLLEAGUE);
  });

  test('TC-SCRUM-100-01 the supervisor builds the next empty week, assigns a member who can come, and publishes; the week is Published', async ({
    page,
  }) => {
    await signIn(page, 'Synthetic Supervisor');

    await test.step('the first week from next week with no shifts and no saved draft: next week on a new database', async () => {
      // an earlier run on the same database may have published next week, or left the supervisor's draft of it saved
      // on the server (SCRUM-170) when it stopped halfway; this run takes the next week with neither
      const status = page.locator('output.week-status');
      for (ahead = 1; ; ahead++) {
        expect(ahead, 'a week with no shifts and no draft within 26 weeks').toBeLessThanOrEqual(26);
        const loaded = page.waitForResponse(
          (response) => response.url().includes('/api/v1/piquetes?week=') && response.ok(),
        );
        const draft = page.waitForResponse(
          (response) => response.request().method() === 'GET' && response.url().includes('/api/v1/schedule-drafts/'),
        );
        await page.getByRole('button', { name: 'Next week', exact: true }).click();
        const week = (await (await loaded).json()) as unknown[];
        const saved = (await draft).status() !== 404;
        if (week.length === 0 && !saved) {
          break;
        }
      }
      await expect(status).toHaveText('No shifts yet');
    });

    await test.step('a Saturday shift that needs a crew member', async () => {
      const edit = page.getByRole('button', { name: 'Edit schedule' });
      if (await edit.isVisible()) {
        await edit.click();
      }
      await page.getByRole('button', { name: /^Add shift on Saturday \d/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Add shift' });
      await dialog.getByRole('button', { name: ROLE, exact: true }).click();
      await dialog.getByRole('button', { name: 'Create shift' }).click();
      await expect(dialog).toBeHidden();
    });

    await test.step(`"who can come" offers ${MEMBER} (checked by the worker), and the supervisor assigns them`, async () => {
      const panel = page.getByRole('region', { name: 'Shift details' });
      const assign = panel.getByRole('button', { name: `Assign ${MEMBER} as ${ROLE}` });
      await expect(async () => {
        // with many members, the list shows a few and a "Show N more" button
        const more = panel.getByRole('button', { name: new RegExp(`^Show \\d+ more who can be ${ROLE}$`) });
        if (await more.isVisible()) {
          await more.click();
        }
        await expect(assign).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: WORKER_ANSWER });
      await assign.click();
      await expect(panel.getByRole('button', { name: `Remove ${MEMBER} as ${ROLE}` })).toBeVisible();
    });

    await test.step('publish; the worker checks the assignment and the week becomes Published', async () => {
      await page.getByRole('button', { name: 'Publish schedule' }).click();
      const started = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && response.url().endsWith('/api/v1/schedule-publications'),
      );
      await page.getByRole('dialog').getByRole('button', { name: 'Publish', exact: true }).click();
      const response = await started;
      expect(response.status()).toBe(202);
      publicationId = ((await response.json()) as { id: string }).id;

      await expect
        .poll(
          async () => {
            const publication = await page.request.get(`/api/v1/schedule-publications/${publicationId}`, {
              headers: { Authorization: `Bearer ${await sessionToken(page)}` },
            });
            return ((await publication.json()) as { status: string }).status;
          },
          { message: 'the publication, checked by the worker', timeout: WORKER_ANSWER },
        )
        .toBe('PUBLISHED');
      await expect(async () => {
        await expect(page.locator('output.week-status')).toHaveText('Published', { timeout: 1_000 });
      }).toPass({ timeout: WORKER_ANSWER });
    });
  });

  test('TC-SCRUM-100-02 the member assigned is told "Schedule published", with their shift', async ({ page }) => {
    await signIn(page, MEMBER);
    const bell = page.getByRole('button', { name: /^Notifications/ });
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    // the bell asks every 30 s; the first ask is at sign-in, after the week was published
    await expect(async () => {
      if (!(await panel.isVisible())) {
        await bell.click();
      }
      await expect(panel.getByText('Schedule published')).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 45_000 });
    await expect(panel.getByText(/You are on 1 shift\b/)).toBeVisible();
  });

  test('TC-SCRUM-100-03 the member opens the published week and sees their own shift: the day and the role', async ({
    page,
  }) => {
    await signIn(page, MEMBER);
    await showWeek(page, ahead);
    await expect(page.locator('output.week-status')).toHaveText('Published');

    // the member opens Schedule on My Shifts (SCRUM-67): the shift is in the column of the right Saturday, marked as theirs
    const saturday = saturdayOf(ahead);
    const shift = page
      .getByRole('listitem', { name: saturday.short, exact: true })
      .getByRole('button', { name: MY_SHIFT });
    await expect(shift).toBeVisible();
    await shift.click();

    const panel = page.getByRole('region', { name: 'Shift details' });
    await expect(panel.getByText(saturday.long, { exact: true })).toBeVisible();
    // the member's own row: only the member on it (or a supervisor) is offered the presence answers. The name is not
    // checked: the PWA loads the members' names for supervisors only
    const crew = panel.getByRole('region', { name: ROLE });
    await expect(crew.getByRole('heading', { name: ROLE, exact: true })).toBeVisible();
    await expect(crew.getByRole('button', { name: "I'm coming" })).toBeVisible();
    await expect(crew.getByRole('button', { name: "I can't come" })).toBeVisible();
  });

  test("TC-SCRUM-100-04 the member says they can't come; the slot is open again (SCRUM-70, SCRUM-71)", async ({
    page,
  }) => {
    await signIn(page, MEMBER);
    // the whole week: once the member can't come, the shift is no longer one of theirs, and leaves My Shifts
    await page.getByRole('button', { name: 'Weekly Schedule', exact: true }).click();
    await showWeek(page, ahead);
    await expect(page.locator('output.week-status')).toHaveText('Published');
    await page.getByRole('button', { name: MY_SHIFT }).click();

    const crew = page.getByRole('region', { name: 'Shift details' }).getByRole('region', { name: ROLE });
    const answered = page.waitForResponse(
      (response) => response.request().method() === 'POST' && /\/api\/v1\/slots\/[^/]+\/presence$/.test(response.url()),
    );
    await crew.getByRole('button', { name: "I can't come" }).click();
    const response = await answered;
    expect(response.status()).toBe(202);
    expect(await response.json()).toMatchObject({ presenceStatus: 'CANNOT_COME', slotStatus: 'OPEN', slotFreed: true });

    await expect(crew.getByText('Nobody yet.')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Saturday .*, 0 of 1 firefighter$/ })).toBeVisible();
  });

  test('TC-SCRUM-100-05 a free and qualified colleague is asked to cover and accepts (SCRUM-72, SCRUM-73)', async ({
    page,
  }) => {
    await signIn(page, COLLEAGUE);
    const bell = page.getByRole('button', { name: /^Notifications/ });
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    const asked = panel.getByRole('listitem').filter({ hasText: 'Can you cover a shift?' });
    // the worker checks every crew member for the open slot; the colleague is asked when the rules accept them
    await expect(async () => {
      await page.reload();
      await bell.click();
      await expect(asked).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: WORKER_ANSWER });
    await expect(asked).toContainText(`${ROLE}, Sat `);

    const accepted = page.waitForResponse(
      (response) => response.request().method() === 'POST' && /\/api\/v1\/cover-requests\/[^/]+\/accept$/.test(response.url()),
    );
    await asked.getByRole('button', { name: 'Accept' }).click();
    expect((await accepted).status()).toBe(200);
    await expect(asked.getByRole('status')).toHaveText('You are covering this shift.');
  });

  test('TC-SCRUM-100-06 the shift shows the colleague instead of the member (SCRUM-73)', async ({ page }) => {
    await signIn(page, 'Synthetic Supervisor');
    await showWeek(page, ahead);
    await page.getByRole('button', { name: /^Saturday .*, 1 of 1 firefighter$/ }).click();

    const crew = page.getByRole('region', { name: 'Shift details' }).getByRole('region', { name: ROLE });
    await expect(crew.getByRole('button', { name: `Remove ${COLLEAGUE} as ${ROLE}` })).toBeVisible();
    await expect(crew.getByRole('button', { name: `Remove ${MEMBER} as ${ROLE}` })).toHaveCount(0);
  });
});

/** The token of the signed-in user, as the PWA keeps it (escala.session in localStorage). */
async function sessionToken(page: Page): Promise<string> {
  const session = await page.evaluate(() => localStorage.getItem('escala.session'));
  expect(session, 'a signed-in session').not.toBeNull();
  return (JSON.parse(session!) as { token: string }).token;
}
