import { expect, test, type Page } from '@playwright/test';
import { axe } from './axe';
import { cut, widestLetters } from './layout-checks';
import { signInAsAdmin } from './made-up-admin';
import { openWithNotifications } from './made-up-notifications';
import { openWeek } from './made-up-week';

/** The app in Portuguese, from the language of the phone or chosen in the account menu (SCRUM-199). Synthetic data only. */

/** Wider than their box on purpose, as in shell.spec.ts: the week goes to the edges of the screen, and so does its hour grid. */
const WIDER_ON_PURPOSE =
  'app-schedule, app-week-schedule, .week-grid *, .week-heading, .week-toggle, .cdk-focus-trap-anchor, .mat-ripple';

const account = (page: Page) => page.getByRole('button', { name: /^(Your account|A tua conta): / });

async function choosePortuguese(page: Page): Promise<void> {
  await account(page).click();
  await page.getByRole('radio', { name: 'Português' }).check();
  await page.keyboard.press('Escape');
}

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

test('TC-SCRUM-199-06 on a phone, how many people each role needs stays inside its card, in a new shift and in the shift', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openWeek(page, 'Synthetic Supervisor');
  await choosePortuguese(page);
  await widestLetters(page);
  const nothingCut = async (root: string) => {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 740 });
      // Material measures the gap for the name of a time box before the letters are made wider
      expect(await cut(page, `${WIDER_ON_PURPOSE}, .mdc-notched-outline__notch`, root), `${width} px`).toEqual([]);
    }
  };

  await page.getByRole('button', { name: 'Semana seguinte' }).click();
  await page.getByRole('button', { name: /^Adicionar turno/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Adicionar turno' });
  for (const role of ['Chefe de equipa', 'Condutor', 'Elemento da equipa']) {
    await dialog.getByRole('button', { name: role, exact: true }).click();
  }
  await expect(dialog.getByRole('textbox', { name: /: necessários$/ })).toHaveCount(3);
  await nothingCut('mat-dialog-container');

  await dialog.getByRole('button', { name: 'Criar turno' }).click();
  await page.getByRole('button', { name: 'Editar horas e vagas' }).click();
  await expect(page.locator('.role-section')).toHaveCount(3);
  await nothingCut('app-shift-panel');
});

test('TC-SCRUM-199-07 on a phone, the five entries of an admin are whole in the bar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  // Only an admin who is a professional has "Extra hours" too
  await page.route(
    (url) => /^\/api\/v1\/members\/[^/]+$/.test(url.pathname),
    (route) => route.fulfill({ json: { serviceType: 'PROFESSIONAL' } }),
  );
  await signInAsAdmin(page);
  await choosePortuguese(page);
  await expect(page.locator('nav.tab-bar a')).toHaveCount(5);
  await widestLetters(page);
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await cut(page, WIDER_ON_PURPOSE, 'nav.tab-bar'), `${width} px`).toEqual([]);
  }
});
