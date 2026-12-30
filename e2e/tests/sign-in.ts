import { expect, type Page } from '@playwright/test';

function startsWith(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
}

/** The user's circle in the bar shown at this width (the page has the phone's bar and the one from 768px). */
export function account(page: Page) {
  return page.getByRole('button', { name: /^Your account: / });
}

/** Signs in with the simulated sign-in screen, as a person does; the bar then has their account (SCRUM-183). */
export async function signIn(page: Page, fullName: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: startsWith(fullName) }).click();
  await expect(account(page)).toHaveAccessibleName(startsWith(`Your account: ${fullName}`));
}

/** Signs out from the page that is open. */
export async function signOut(page: Page): Promise<void> {
  await account(page).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
}
