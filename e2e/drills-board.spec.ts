import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, navButton, openArchive } from './fixtures';

/**
 * Resolver un ejercicio y mover en el tablero de análisis, en Día y Noche, en
 * escritorio y celular. Conversión sirve para esto porque sus posiciones viajan
 * en el bundle: no hace falta ninguna partida en la base.
 *
 * Con VERIFY_SHOTS=<carpeta> guarda además una captura de cada pantalla (lo usa
 * la skill /verify).
 */

const { items } = JSON.parse(
  readFileSync(new URL('../src/constants/conversionQueue.json', import.meta.url), 'utf8')
) as { items: { id: string; acceptedUci: string[] }[] };

const square = (page: Page, name: string) => page.locator(`[data-square="${name}"]`);

const shot = async (page: Page, name: string) => {
  const dir = process.env.VERIFY_SHOTS;
  if (!dir) return;
  await page.locator('.board-frame').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: `${dir}/${name}.png`, animations: 'disabled' });
};

const openTab = async (page: Page, mobile: boolean, tab: string) => {
  if (mobile) await page.getByRole('button', { name: 'Abrir menú' }).click();
  await openArchive(page);
  await navButton(page, tab).click();
};

const expectNoSidewaysScroll = async (page: Page) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
};

for (const theme of ['light', 'dark'] as const) {
  for (const width of [1600, 390]) {
    test.describe(`${theme} a ${width} px`, () => {
      const mobile = width < 1024;
      const errors: string[] = [];

      test.use({ viewport: { width, height: mobile ? 844 : 1000 } });

      test.beforeEach(async ({ page }) => {
        errors.length = 0;
        page.on('pageerror', e => errors.push(e.message));
        page.on('console', m => {
          const { url } = m.location();
          // El 404 de /api/profile es del contrato (ver fixtures.ts): cuenta sin perfil.
          if (m.type() === 'error' && !url.endsWith('/api/profile')) errors.push(`${m.text()} (${url})`);
        });
        await page.addInitScript(t => localStorage.setItem('chess-dashboard-theme', t), theme);
        await page.goto('/');
      });

      test('should solve a conversion drill', async ({ page }) => {
        await openTab(page, mobile, 'Ejercicios');
        await page.getByRole('tab', { name: 'Conversión', exact: true }).click();
        await page.getByRole('tab', { name: /^Partidas \(/ }).click();

        // El id del campo de candidatas dice qué posición salió.
        const id = await page.locator('textarea[id^="candidates-"]').getAttribute('id');
        const uci = items.find(i => `candidates-${i.id}` === id)?.acceptedUci[0];
        expect(uci, `sin jugada aceptada para ${id}`).toBeTruthy();

        await square(page, uci!.slice(0, 2)).click();
        await square(page, uci!.slice(2, 4)).click();
        await expect(page.getByText('Anotado como correcto')).toBeVisible({ timeout: 30_000 });
        await expectNoSidewaysScroll(page);
        await shot(page, `drill-${theme}-${width}`);
        expect(errors).toEqual([]);
      });

      test('should load a game and move on the analysis board', async ({ page }) => {
        await openTab(page, mobile, 'Tablero de análisis');
        await page.getByRole('button', { name: /Cargar una partida/ }).click();
        await page.getByLabel('Pegar un PGN').fill('1. e4 e5 2. Nf3 Nc6 *');
        await page.getByRole('button', { name: 'Cargar PGN' }).click();

        await square(page, 'd2').click();
        await square(page, 'd4').click();
        await expect(square(page, 'd4').locator('[data-piece="wP"]')).toBeVisible();
        await expectNoSidewaysScroll(page);
        await shot(page, `tablero-${theme}-${width}`);
        expect(errors).toEqual([]);
      });
    });
  }
}
