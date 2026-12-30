import { expect, test, type Page } from '@playwright/test';
import { axe } from './axe';
import { cut, widestLetters } from './layout-checks';
import { openWithNotifications } from './made-up-notifications';

/** The app in Portuguese, from the language of the phone or chosen in the account menu (SCRUM-199). Synthetic data only. */

/** Wider than their box on purpose, as in shell.spec.ts: the week goes to the edges of the screen, and so does its hour grid. */
const WIDER_ON_PURPOSE =
  'app-schedule, app-week-schedule, .week-grid *, .week-heading, .week-toggle, .cdk-focus-trap-anchor, .mat-ripple';

const account = (page: Page) => page.getByRole('button', { name: /^(Your account|A tua conta): / });

test.describe('On a phone in Portuguese', () => {
  test.use({ locale: 'pt-PT', viewport: { width: 360, height: 740 } });

  test('TC-SCRUM-199-01 the app is in Portuguese from the sign-in screen on', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Quem és?' })).toBeVisible();
    await expect(page).toHaveTitle('Entrar – Escala');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT');

    await page.getByRole('button', { name: /^Synthetic Member\b/ }).click();
    await expect(page.getByRole('button', { name: 'Os meus turnos' })).toBeVisible();
    await page.getByRole('link', { name: 'Quando não posso' }).filter({ visible: true }).click();
    await expect(page.getByRole('heading', { name: 'Quando não posso' })).toBeVisible();
  });
});

test('TC-SCRUM-199-03, 04 another language in the menu changes the page at once and keeps what is written; nothing is cut', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWithNotifications(page, 'Synthetic Member');
  await page.goto('/unavailability');
  const byHand = page.getByRole('button', { name: 'Pick the dates myself' });
  const start = page.locator('input[name="startDate"]');
  await expect(byHand.or(start)).toBeVisible();
  if (await byHand.isVisible()) {
    await byHand.click();
  }
  await start.fill('2026-12-26');

  await account(page).click();
  await page.getByRole('radio', { name: 'Português' }).check();
  await expect(page.getByRole('dialog', { name: 'A tua conta' })).toBeVisible();
  expect(await axe(page, 'the account menu in Portuguese')).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Quando não posso' })).toBeVisible();
  await expect(start).toHaveValue('2026-12-26');

  await page.goto('/?view=week');
  await expect(page.getByRole('heading', { name: 'sábado, 26 de dezembro' })).toBeVisible();
  await widestLetters(page);
  for (const width of [360, 320, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await cut(page, WIDER_ON_PURPOSE), `${width} px`).toEqual([]);
  }
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole('button', { name: /^Notificações/ }).click();
  await expect(page.getByRole('dialog', { name: 'Notificações' })).toContainText('Podes cobrir um turno?');
  expect(await cut(page, WIDER_ON_PURPOSE, '.panel')).toEqual([]);
  await page.getByRole('button', { name: 'Limpar todas' }).click();
  await expect(page.getByText('Notificações limpas.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Anular' })).toBeVisible();
  expect(await cut(page, WIDER_ON_PURPOSE, '.panel')).toEqual([]);
});
