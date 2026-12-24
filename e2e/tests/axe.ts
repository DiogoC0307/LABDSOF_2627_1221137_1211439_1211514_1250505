import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** Waits until what is opening is open: a dialog still opening is smaller, and has half its contrast. */
export async function animationsDone(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((each) => Number.isFinite(each.effect?.getComputedTiming().endTime))
        .map((each) => each.finished.catch(() => undefined)),
    ).then(() => undefined),
  );
}

/** What axe finds against WCAG 2.1 A and AA that is serious or critical, one line for each element. */
export async function axe(page: Page, where: string): Promise<string[]> {
  await animationsDone(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .flatMap((violation) => violation.nodes.map((node) => ({ rule: violation.id, html: node.html })))
    .map(({ rule, html }) => `${where}: ${rule} ${html.slice(0, 160)}`);
}
