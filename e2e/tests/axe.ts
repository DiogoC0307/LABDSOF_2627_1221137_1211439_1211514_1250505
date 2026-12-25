import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** What axe finds against WCAG 2.1 A and AA that is serious or critical, one line for each element. */
export async function axe(page: Page, where: string): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .flatMap((violation) => violation.nodes.map((node) => ({ rule: violation.id, html: node.html })))
    .filter(({ rule, html }) => !waitsForScrum184(rule, html))
    .map(({ rule, html }) => `${where}: ${rule} ${html.slice(0, 160)}`);
}

/**
 * SCRUM-184: the name of a shift card ("Thursday 08:00 to 20:00, 3 of 4 firefighters") does not have the words of the
 * card as they are written on it (WCAG 2.5.3). The card is made again in SCRUM-184, which removes this exception.
 */
function waitsForScrum184(rule: string, html: string): boolean {
  return rule === 'label-content-name-mismatch' && /^<button[^>]*\bclass="shift-card\b/.test(html);
}
