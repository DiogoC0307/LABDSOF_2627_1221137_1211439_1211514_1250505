import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { signIn } from './sign-in';

/**
 * The hour limits on the admin's Settings page (SCRUM-177), against the real API, with the keyboard only and on a
 * phone. The values there were are put back at the end. Synthetic data only.
 */

const PHONES = [320, 360] as const;

test.describe('Settings, hour limits (SCRUM-177)', () => {
  test.use({ actionTimeout: 15_000, viewport: { width: 360, height: 740 } });

  test('TC-SCRUM-177-01, 05 the admin changes a limit with the keyboard and finds it in the history', async ({ page }) => {
    await openSettings(page);
    const weekly = field(page, 'Volunteers', 'Per week');
    const before = await weekly.inputValue();
    const after = before === '30' ? '31' : '30';
    try {
      await type(page, weekly, after);
      await expect(page.getByText('Saved.')).toBeVisible();
      await expect(page.getByText(/^Changed by Synthetic Admin on \d{1,2} \w+ \d{4}$/)).toBeVisible();

      const history = page.getByRole('button', { name: 'History' });
      await tabTo(page, history);
      await page.keyboard.press('Enter');
      await expect(history).toHaveAttribute('aria-expanded', 'true');
      const newest = page.locator('#hour-limits-history li').first();
      await expect(newest).toContainText(`Volunteers, per week: ${before} h to ${after} h`);
      await expect(newest).toContainText('Synthetic Admin');
      expect(await problems(page)).toEqual([]);

      await page.reload();
      await expect(weekly).toHaveValue(after);
    } finally {
      await openSettings(page);
      await type(page, weekly, before);
      await expect(page.getByText('Saved.')).toBeVisible();
    }
  });

  test('TC-SCRUM-177-03 a limit over 168 is refused under its field and nothing is saved', async ({ page }) => {
    await openSettings(page);
    const extra = field(page, 'Professionals', 'Extra per week');
    const before = await extra.inputValue();
    await type(page, extra, '169');
    await expect(page.getByText('Use a number from 1 to 168.')).toBeVisible();
    await expect(extra).toBeFocused();
    await expect(extra).toHaveAccessibleDescription(/^Use a number from 1 to 168\. Whole hours, from 1 to 168\./);
    expect(await problems(page)).toEqual([]);

    await page.reload();
    await expect(extra).toHaveValue(before);
  });
});

async function openSettings(page: Page): Promise<void> {
  if (page.url() === 'about:blank') {
    await signIn(page, 'Synthetic Admin');
  }
  await page.goto('/settings');
  await expect(field(page, 'Volunteers', 'Per week')).toBeVisible();
}

function field(page: Page, group: string, label: string): Locator {
  return page.getByRole('group', { name: group }).getByRole('textbox', { name: label, exact: true });
}

/** Moves to the control with Tab, as a person with no mouse does. */
async function tabTo(page: Page, control: Locator): Promise<void> {
  for (let presses = 0; presses < 30; presses++) {
    if (await control.evaluate((each) => each === document.activeElement)) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  await expect(control).toBeFocused();
}

/** Writes the value with the keyboard and saves with Enter. */
async function type(page: Page, control: Locator, value: string): Promise<void> {
  await tabTo(page, control);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
}

/** What scrolls sideways on a phone, and what axe finds serious or critical against WCAG 2.1 A and AA. */
async function problems(page: Page): Promise<string[]> {
  const found: string[] = [];
  for (const width of PHONES) {
    await page.setViewportSize({ width, height: 740 });
    const wider = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (wider > 0) {
      found.push(`${wider} px wider than ${width} px`);
    }
  }
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return found.concat(
    violations.filter(({ impact }) => impact === 'serious' || impact === 'critical').map(({ id }) => `axe: ${id}`),
  );
}
