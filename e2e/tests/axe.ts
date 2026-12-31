import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/**
 * Waits until what is opening is open: a dialog still opening is smaller, and has half its contrast. It starts to grow a frame
 * after it is on the page, which is long on a busy machine: until then nothing moves, and it is at its smallest (SCRUM-219).
 */
export async function animationsDone(page: Page): Promise<void> {
  await expect(page.locator('mat-dialog-container:not(.mdc-dialog--open)')).toHaveCount(0);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((each) => Number.isFinite(each.effect?.getComputedTiming().endTime))
        .map((each) => each.finished.catch(() => undefined)),
    ).then(() => undefined),
  );
}

/**
 * The dialog has opened, and has the focus. It takes it a moment after it is seen, which is long on a busy machine: a button
 * in it that was given the focus before that loses it, and the key goes to the first button (SCRUM-216). A button that goes
 * away when it is pressed gives the focus to the title, and the dialog then takes it to its first button (SCRUM-219).
 */
export async function dialogReady(page: Page): Promise<void> {
  await expect(page.locator('mat-dialog-container:focus-within')).toHaveCount(1);
}

/**
 * What axe finds against WCAG 2.1 A and AA that is serious or critical, one line for each element. "The name has the words
 * that are seen" (2.5.3) is one of axe's experimental rules, turned on here.
 *
 * The rest does not fail a test: what is moderate or minor, and axe's best practices, which are not WCAG. It is written in the
 * report of the run, as annotations of the test (SCRUM-189).
 */
export async function axe(page: Page, where: string): Promise<string[]> {
  await animationsDone(page);
  const { violations } = await new AxeBuilder({ page })
    .setLegacyMode() // In half the time: the other mode opens one more page for each, for the frames, and Escala has none
    .options({
      runOnly: { type: 'tag', values: [...WCAG, 'best-practice'] },
      rules: { 'label-content-name-mismatch': { enabled: true } },
    })
    .analyze();
  const found: string[] = [];
  for (const { id, impact, tags, nodes } of violations) {
    const fails = !tags.includes('best-practice') && (impact === 'serious' || impact === 'critical');
    for (const { html } of nodes) {
      if (fails) {
        found.push(`${where}: ${id} ${html.slice(0, 160)}`);
      } else {
        test.info().annotations.push({ type: `axe, ${impact}`, description: `${where}: ${id} ${html.slice(0, 160)}` });
      }
    }
  }
  return found;
}

/** The same on a phone and on a computer, without opening the page twice: 360 and 1280 px. The size goes back to what it was. */
export async function axeAtBothWidths(page: Page, where: string): Promise<string[]> {
  const before = page.viewportSize()!;
  const found: string[] = [];
  for (const size of [{ width: 360, height: 740 }, { width: 1280, height: 900 }]) {
    await page.setViewportSize(size);
    found.push(...(await axe(page, `${where}, ${size.width} px`)));
  }
  await page.setViewportSize(before);
  return found;
}
