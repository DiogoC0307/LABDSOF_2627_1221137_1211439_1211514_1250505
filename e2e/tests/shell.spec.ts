import { expect, test, type Page } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { axe } from './axe';
import { cut } from './layout-checks';
import { appKeptOffline } from './service-worker';
import { account, signIn, signOut as signOutHere } from './sign-in';

/**
 * The look and the shell of the app on a phone (SCRUM-183, which closes SCRUM-163): one set of colours, the bars and
 * the account menu, the icons served by the app, no sideways scroll, and axe on every page. In a browser, because
 * jsdom has no layout, no fonts and no media queries. Synthetic data only.
 */

const PHONES = [320, 360] as const;
const WEB = join(__dirname, '..', '..', 'apps', 'web', 'src');

/**
 * The names in apps/web/public/icons/material-symbols.woff2, in alphabetical order as Google Fonts wants them. For a
 * new icon: add its name here, open this address in Chrome with the names separated by commas, and save the woff2 file
 * the answer points to over the old one:
 * https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0,0&icon_names=<names>
 */
const SERVED_ICONS = [
  'add',
  'approval',
  'arrow_back',
  'block',
  'calendar_month',
  'event_available',
  'event_busy',
  'expand_more',
  'front_hand',
  'group',
  'help',
  'local_fire_department',
  'notifications',
  'person_add',
  'person_off',
  'person_remove',
  'schedule',
  'search',
  'settings',
  'swap_horiz',
  'warning',
];

/** The app's source files (no tests), by their path under apps/web/src with "/" on every system. */
function sources(extensions: RegExp): { path: string; text: string }[] {
  return readdirSync(WEB, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && extensions.test(entry.name) && !entry.name.endsWith('.spec.ts'))
    .map((entry) => join(entry.parentPath, entry.name))
    .map((file) => ({ path: relative(WEB, file).split(sep).join('/'), text: readFileSync(file, 'utf8') }));
}

interface View {
  name: string;
  open: (page: Page) => Promise<void>;
}

async function openSchedule(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('output.week-status')).not.toBeEmpty();
}

const SCHEDULE: View = { name: 'Schedule', open: openSchedule };
const NOTIFICATIONS: View = {
  name: 'Notifications',
  open: async (page) => {
    await openSchedule(page);
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await expect(page.getByRole('dialog', { name: 'Notifications' })).toBeVisible();
  },
};
const ACCOUNT: View = {
  name: 'Your account',
  open: async (page) => {
    await openSchedule(page);
    await account(page).click();
    await expect(page.getByRole('dialog', { name: 'Your account' })).toBeVisible();
  },
};
const UNAVAILABILITY: View = {
  name: "When I can't",
  open: async (page) => {
    await page.goto('/unavailability');
    await expect(page.getByRole('heading', { name: "When I can't" })).toBeVisible();
  },
};
const MEMBERS: View = {
  name: 'Members',
  open: async (page) => {
    await page.goto('/members');
    await expect(page.locator('[data-member-id]').first()).toBeVisible();
  },
};
const MEMBER_FORM: View = {
  name: 'Register member',
  open: async (page) => {
    await page.goto('/members/new');
    await page.getByRole('button', { name: 'Add licence' }).click();
    await page.getByRole('button', { name: 'Add certification' }).click();
    await expect(page.getByLabel('Certification 1 expires on')).toBeVisible();
  },
};
/** As the admin reads them, then with the approval on, which shows one more field; nothing is saved. */
const SETTINGS: View[] = [
  {
    name: 'Settings',
    open: async (page) => {
      await page.goto('/settings');
      await expect(page.getByRole('switch')).toBeVisible();
    },
  },
  {
    name: 'Settings, with approval',
    open: async (page) => {
      await page.goto('/settings');
      await page.getByRole('switch').click(); // Material's switch is a button: check() wants it on at once
      await expect(page.getByRole('button', { name: 'Add role' })).toBeVisible();
    },
  },
];
/** A swap and a cover to approve (SCRUM-74), made up here: one as it arrives, one with Reject open and no reason. */
const APPROVALS: View = {
  name: 'Notifications to approve',
  open: async (page) => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000074${n}`;
    const asked = {
      week: '2031-W01',
      startsAt: '2031-01-04T08:00:00Z',
      endsAt: '2031-01-04T20:00:00Z',
      role: 'DRIVER',
      createdAt: '2026-01-01T10:00:00Z',
      read: false,
    };
    await page.route('**/api/v1/notifications', (route) =>
      route.fulfill({
        json: [
          { ...asked, id: id(1), type: 'SWAP_APPROVAL_REQUESTED', swapRequestId: id(2), counterpartRole: 'DRIVER' },
          { ...asked, id: id(3), type: 'COVER_APPROVAL_REQUESTED', coverRequestId: id(4) },
        ],
      }),
    );
    await page.route(`**/api/v1/swaps/${id(2)}`, (route) =>
      route.fulfill({ json: { status: 'AWAITING_APPROVAL', requesterName: 'Synthetic Lopes', colleagueName: 'Synthetic Antunes' } }),
    );
    await page.route(`**/api/v1/cover-requests/${id(4)}`, (route) =>
      route.fulfill({
        json: {
          status: 'AWAITING',
          vacatedMemberName: 'Synthetic Lopes',
          awaitingMemberId: id(5),
          awaitingMemberName: 'Synthetic Antunes',
        },
      }),
    );
    await openSchedule(page);
    await page.getByRole('button', { name: /^Notifications/ }).click();
    const list = page.getByRole('dialog', { name: 'Notifications' });
    await expect(list.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(2);
    await expect(list.getByText('Synthetic Lopes leaves, Synthetic Antunes comes in.')).toBeVisible();
    await list.getByRole('button', { name: 'Reject', exact: true }).last().click();
    await list.locator('.send-reject').click();
    await expect(list.getByText('Write a reason.')).toBeVisible();
    await page.unrouteAll();
  },
};

const openExtraHours = async (page: Page) => {
  await page.goto('/extra-hours');
  await expect(page.getByRole('heading', { name: 'Extra hours', exact: true })).toBeVisible();
};

/** The longest list a professional can have: every state, with the form to contest open. */
const EXTRA_HOURS: View = {
  name: 'Extra hours',
  open: async (page) => {
    const request = {
      kind: 'CALL_OUT',
      shiftStartsAt: null,
      startsAt: '2031-01-04T20:00:00Z',
      endsAt: '2031-01-05T02:30:00Z',
      reason: 'Synthetic reason, long enough to take more than one line on a phone',
      rejectionReason: 'Synthetic rejection',
      contestComment: null,
      finalRejectionReason: null,
      decidedAt: null,
    };
    await page.route('**/api/v1/extra-hours', (route) =>
      route.fulfill({
        json: ['IN_PROGRESS', 'WAITING', 'APPROVED', 'REJECTED', 'CONTESTED', 'REJECTED_AGAIN'].map((status, n) => ({
          ...request,
          id: `00000000-0000-4000-8000-00000000084${n}`,
          status,
          endsAt: status === 'IN_PROGRESS' ? null : request.endsAt,
        })),
      }),
    );
    await openExtraHours(page);
    await page.getByRole('button', { name: 'Contest', exact: true }).click();
    await page.getByRole('button', { name: 'Contest', exact: true }).click();
    await expect(page.getByText('Write a comment.')).toBeVisible();
    await page.unrouteAll();
  },
};

const REGISTER_CALL_OUT: View = {
  name: 'Register call-out',
  open: async (page) => {
    await openExtraHours(page);
    await page.getByRole('button', { name: 'Register call-out' }).click();
    const dialog = page.getByRole('dialog', { name: 'Register call-out' });
    await dialog.getByRole('button', { name: 'Register', exact: true }).click();
    await expect(dialog.getByText('Write a reason.')).toBeVisible();
  },
};

const EXTRA_HOURS_TO_DECIDE: View = {
  name: 'Extra hours to decide',
  open: async (page) => {
    const review = {
      memberName: 'Synthetic Lopes',
      version: 2,
      request: {
        id: '00000000-0000-4000-8000-000000000850',
        kind: 'EXTENSION',
        status: 'CONTESTED',
        shiftStartsAt: '2031-01-04T08:00:00Z',
        startsAt: '2031-01-04T20:00:00Z',
        endsAt: '2031-01-05T02:30:00Z',
        reason: 'Synthetic reason',
        rejectionReason: 'Synthetic rejection',
        contestComment: 'Synthetic comment',
        finalRejectionReason: null,
        decidedAt: null,
      },
      weeks: [{ week: '2031-W01', approvedMinutes: 300, requestMinutes: 390, limitHours: 10, overLimit: true }],
    };
    await page.route('**/api/v1/extra-hours/reviews', (route) =>
      route.fulfill({ json: { toDecide: [review], decided: [review] } }),
    );
    await openExtraHours(page);
    await page.getByRole('button', { name: 'Reject', exact: true }).click();
    await page.getByRole('button', { name: 'Reject', exact: true }).click();
    await expect(page.getByText('Write a reason.')).toBeVisible();
    await page.unrouteAll();
  },
};

/** Every page, with someone who can open it: each role has a menu and a Schedule of its own. */
const VIEWS: { user: string; views: View[] }[] = [
  { user: 'Synthetic Member', views: [SCHEDULE, NOTIFICATIONS, ACCOUNT, UNAVAILABILITY] },
  {
    user: 'Synthetic Supervisor',
    views: [
      SCHEDULE,
      {
        name: 'Next week, being edited',
        open: async (page) => {
          await openSchedule(page);
          await page.getByRole('button', { name: 'Next week', exact: true }).click();
          // a coming week is edited at once, when it has loaded; "Edit schedule" is of this week, and still there for an instant
          await expect(page.getByRole('button', { name: 'Edit schedule' })).toHaveCount(0);
          await expect(page.getByRole('button', { name: /^Add shift on / }).first()).toBeVisible();
        },
      },
      MEMBERS,
      APPROVALS,
      EXTRA_HOURS_TO_DECIDE,
    ],
  },
  { user: 'Synthetic Admin', views: [SCHEDULE, UNAVAILABILITY, EXTRA_HOURS, REGISTER_CALL_OUT, MEMBERS, MEMBER_FORM, ...SETTINGS] },
];

test.describe('App shell (SCRUM-183)', () => {
  test.use({ actionTimeout: 15_000 });

  test('TC-SCRUM-183-01 the colours are only in styles.scss, not in the pages and components', () => {
    const colour = /#[0-9a-f]{3,8}\b(?!')|\b(?:rgb|hsl)a?\(/gi;
    const own = sources(/\.(?:html|css|scss|ts)$/)
      .filter(({ path }) => path !== 'styles.scss' && path !== 'index.html')
      .flatMap(({ path, text }) => (text.match(colour) ?? []).map((value) => `${path}: ${value}`));
    expect(own).toEqual([]);
  });

  test('TC-SCRUM-183-02 on a phone the bars are 56 and 64 px, and Sign out is in the account menu, by keyboard too', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await signIn(page, 'Synthetic Member');
    // the bar's own height, without the 1 px line under it
    expect(await page.locator('header:visible').evaluate((bar) => bar.clientHeight)).toBe(56);
    expect((await page.locator('nav.tab-bar').boundingBox())?.height).toBe(64);
    await expect(page.getByText('Sign out')).toHaveCount(0);

    const menu = page.getByRole('dialog', { name: 'Your account' });
    await account(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu).toContainText('Synthetic Member');
    await expect(menu.locator('.account-role')).toHaveText('Member');
    await expect(menu.getByRole('radio', { name: 'English' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(account(page)).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(menu.getByRole('radio', { name: 'English' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menu.getByRole('button', { name: 'Sign out' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
  });

  test('TC-SCRUM-183-02 from 768 px there is one bar of 64 px, on one line', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await signIn(page, 'Synthetic Admin');
    expect(await page.locator('header:visible').evaluate((bar) => bar.clientHeight)).toBe(64);
    await expect(page.locator('.session:visible')).toHaveCount(0);

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.locator('.session:visible')).toHaveText('Synthetic Admin');
  });

  for (const width of PHONES) {
    test(`TC-SCRUM-183-04, TC-SCRUM-163-01, TC-SCRUM-163-03 nothing scrolls sideways and no menu entry is cut at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 });
      const wider = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
      expect(await wider(), 'Sign in').toBe(0);

      for (const { user, views } of VIEWS) {
        await signIn(page, user);
        for (const view of views) {
          await view.open(page);
          expect(await wider(), `${view.name}, ${user}`).toBe(0);
        }
        await expect(page.locator('nav.tab-bar a')).toHaveCount({ 'Synthetic Member': 2, 'Synthetic Supervisor': 4 }[user] ?? 5);
        expect(await menuEntriesCut(page), `menu entries cut, ${user}`).toEqual([]);
        // the same with the text at twice the size
        await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
        expect(await menuEntriesCut(page), `menu entries cut, large text, ${user}`).toEqual([]);
        await signOut(page);
      }
    });
  }

  test('TC-SCRUM-182-07 from 320 to 1280 px nothing is cut or scrolls sideways on any page, and every title has the same size', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
    await atEveryWidth(page, 'Sign in');
    for (const { user, views } of VIEWS) {
      await page.setViewportSize({ width: 320, height: 640 });
      await signIn(page, user);
      for (const view of views) {
        await page.setViewportSize({ width: 320, height: 640 });
        await view.open(page);
        await atEveryWidth(page, `${view.name}, ${user}`);
      }
      await signOut(page);
    }
  });

  test('TC-SCRUM-183-05, TC-SCRUM-163-02 a select and a text box have the same height, 48 px or more', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await signIn(page, 'Synthetic Admin');
    await MEMBER_FORM.open(page);
    const heights = await page
      .locator('form select, form input:not([type="checkbox"])')
      .evaluateAll((fields) => fields.map((field) => field.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(8);
    expect(new Set(heights).size, `one height: ${heights.join(', ')}`).toBe(1);
    expect(heights[0]).toBeGreaterThanOrEqual(48);
  });

  for (const width of [360, 1280]) {
    test(`TC-SCRUM-163-04 the note of a week still being checked starts where the week starts at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await stillChecking(page);
      const note = page.locator('output.notice', { hasText: 'Still checking the members on this week.' });
      await expect(note).toBeVisible();
      const edges = (box: { x: number; width: number } | null) => [box!.x, box!.x + box!.width];
      expect(edges(await note.boundingBox())).toEqual(edges(await page.locator('.week-grid').boundingBox()));
      expect((await note.boundingBox())!.x).toBeGreaterThanOrEqual(16);
    });
  }

  for (const viewport of [
    { width: 360, height: 740 },
    { width: 1280, height: 900 },
  ]) {
    test(`TC-SCRUM-183-08 axe finds nothing serious or critical on any page at ${viewport.width} px (RNF10)`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
      const found = await axe(page, 'Sign in');

      for (const { user, views } of VIEWS) {
        await signIn(page, user);
        for (const view of views) {
          await view.open(page);
          found.push(...(await axe(page, `${view.name}, ${user}`)));
        }
        await signOut(page);
      }
      expect(found).toEqual([]);
    });
  }

  test('TC-SCRUM-182-44 an iPhone gets a PNG of 180 px with no transparent part, and no icon is the one of Angular', async ({ page }) => {
    await page.goto('/');
    const drawn = await page.evaluate(async () => {
      const draw = async (address: string) => {
        const image = new Image();
        image.src = address;
        await image.decode();
        const { naturalWidth: width, naturalHeight: height } = image;
        const canvas = Object.assign(document.createElement('canvas'), { width, height });
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, width, height);
        const seeThrough = data.filter((value, index) => index % 4 === 3 && value < 255).length;
        return { width, height, seeThrough, top: [...context.getImageData(width / 2, 1, 1, 1).data] };
      };
      const home = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')!.href;
      const type = (await fetch(home)).headers.get('content-type');
      return { type, home: await draw(home), favicon: (await draw('/favicon.ico')).top };
    });
    const blue = [11, 92, 171, 255]; // The colour of icon.svg
    expect(drawn).toEqual({ type: 'image/png', home: { width: 180, height: 180, seeThrough: 0, top: blue }, favicon: blue });
  });

  test('TC-SCRUM-183-09 every icon the app uses is in the file it serves', async ({ page }) => {
    const used = new Set<string>();
    for (const { text } of sources(/\.(?:html|ts)$/)) {
      for (const [, inList, inTemplate] of text.matchAll(/\bicon: '(\w+)'|<mat-icon[^>]*>\s*(\w+)\s*<\/mat-icon/g)) {
        used.add(inList ?? inTemplate);
      }
    }
    expect(used.size).toBeGreaterThan(10);
    expect([...used].filter((name) => !SERVED_ICONS.includes(name))).toEqual([]);

    await page.goto('/');
    expect(await iconsNotDrawn(page, SERVED_ICONS)).toEqual([]);
    // the check itself: a name that is not in the file shows as a word
    expect(await iconsNotDrawn(page, ['ambulance'])).toEqual(['ambulance']);
  });

  test.describe('with the service worker', () => {
    test.use({ serviceWorkers: 'allow' });

    test('TC-SCRUM-183-03 after the first visit the app opens offline with its icons, asking no other site (RNF06)', async ({
      page,
      context,
      baseURL,
    }) => {
      const elsewhere: string[] = [];
      context.on('request', (request) => {
        if (new URL(request.url()).origin !== new URL(baseURL!).origin) {
          elsewhere.push(request.url());
        }
      });
      await page.goto('/');
      await appKeptOffline(page);

      await context.setOffline(true);
      await expect(async () => {
        await page.reload();
        await expect(page.getByRole('heading', { name: 'Escala' })).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 15_000 });
      expect(await iconsNotDrawn(page, SERVED_ICONS)).toEqual([]);
      expect(elsewhere).toEqual([]);
    });
  });
});

/**
 * Wider than their box on purpose: the week, which goes to the edges of the screen; the hour grid, where what does not
 * fit goes whole to a second column, out of the card (TC-SCRUM-184-12, TC-SCRUM-182-04 look into it); the rows of a
 * shift, whose colour goes past the text; and what Material draws around its fields, its switch and a press.
 */
const WIDER_ON_PURPOSE = [
  'app-schedule, app-week-schedule, .week-grid *, .week-heading, .week-toggle',
  '.crew, :has(> .crew)',
  'mat-slide-toggle, mat-slide-toggle *, :has(> mat-slide-toggle), .mdc-notched-outline *',
  '.mat-ripple, .mat-ripple-element, .cdk-focus-trap-anchor, .mat-mdc-dialog-component-host',
].join();

async function atEveryWidth(page: Page, where: string): Promise<void> {
  for (const width of [320, 360, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: width < 768 ? 640 : 900 });
    const seen = `${where}, ${width} px`;
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), seen).toBe(0);
    for (const part of ['main', '.cdk-overlay-container']) {
      expect(await cut(page, WIDER_ON_PURPOSE, part), `cut: ${seen}`).toEqual([]);
    }
    const titles = await page.locator('h1:visible').evaluateAll((all) => all.map((each) => parseFloat(getComputedStyle(each).fontSize)));
    expect(titles.filter((size) => size < 26 || size > 30), `title: ${seen}`).toEqual([]);
  }
}

/** The entries of the phone's menu with an icon or a word that is not all inside its part of the bar. */
async function menuEntriesCut(page: Page): Promise<(string | null)[]> {
  return page.locator('nav.tab-bar a').evaluateAll((tabs) =>
    tabs
      .filter((tab) => {
        const box = tab.getBoundingClientRect();
        return Array.from(tab.children).some((part) => {
          const inner = part.getBoundingClientRect();
          return (
            inner.left < box.left ||
            inner.right > box.right ||
            inner.bottom > window.innerHeight ||
            part.scrollWidth > part.clientWidth
          );
        });
      })
      .map((tab) => tab.textContent),
  );
}

/**
 * The supervisor publishes a week and its checks do not finish in a minute. The answers about that week are made up
 * here, and the minute is the browser's clock moved on, so nothing is saved.
 */
async function stillChecking(page: Page): Promise<void> {
  await page.clock.install();
  await signIn(page, 'Synthetic Supervisor');
  const publication = { id: '00000000-0000-4000-8000-000000000163', week: '', status: 'CHECKING', conflicts: [] };
  await page.route('**/api/v1/piquetes?week=*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/schedule-drafts/*', (route) =>
    route.fulfill({ status: route.request().method() === 'GET' ? 404 : 200, json: {} }),
  );
  await page.route('**/api/v1/schedule-publications', (route) => route.fulfill({ status: 202, json: publication }));
  await page.route('**/api/v1/schedule-publications/*', (route) => route.fulfill({ json: publication }));

  await page.getByRole('button', { name: 'Next week', exact: true }).click();
  await page.getByRole('button', { name: /^Add shift on Saturday \d/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Add shift' });
  await dialog.getByRole('button', { name: 'Crew member', exact: true }).click();
  await dialog.getByRole('button', { name: 'Create shift' }).click();
  await page.getByRole('button', { name: 'Close shift details' }).click(); // over the page on a phone
  await page.getByRole('button', { name: /^Publish( schedule)?$/ }).click(); // "Publish" on a phone
  await page.getByRole('dialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Publishing…' })).toBeVisible();
  await page.clock.fastForward(61_000);
}

/** From the Schedule, as a view can leave a list or a dialog open over the page. */
async function signOut(page: Page): Promise<void> {
  await openSchedule(page);
  await signOutHere(page);
}

/** The names that the icon font shows as a word: an icon is exactly as wide as its font size. */
async function iconsNotDrawn(page: Page, names: string[]): Promise<string[]> {
  return page.evaluate(async (icons) => {
    await document.fonts.load("24px 'Material Symbols Outlined'");
    return icons.filter((name) => {
      const icon = document.createElement('span');
      icon.className = 'material-symbols-outlined';
      icon.style.position = 'absolute';
      icon.textContent = name;
      document.body.append(icon);
      const { width } = icon.getBoundingClientRect();
      icon.remove();
      return width !== 24;
    });
  }, names);
}
