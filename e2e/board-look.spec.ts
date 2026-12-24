import { test, expect, navButton, openArchive } from './fixtures';

/**
 * Tablero «Azul» y piezas «Cristal»: se eligen en la barra lateral, cambian el
 * tablero abierto y siguen ahí al recargar, en Día y Noche. Con
 * VERIFY_SHOTS=<carpeta> guarda capturas (lo usa la skill /verify).
 */
for (const theme of ['light', 'dark'] as const) {
  for (const width of [1600, 390]) {
    test(`should switch to the blue board and glass pieces (${theme}, ${width} px)`, async ({ page }) => {
      const mobile = width < 1024;
      await page.setViewportSize({ width, height: mobile ? 844 : 1000 });
      await page.addInitScript(t => localStorage.setItem('chess-dashboard-theme', t), theme);
      await page.goto('/');

      if (mobile) await page.getByRole('button', { name: 'Abrir menú' }).click();
      await page.getByRole('button', { name: 'Tablero Azul' }).click();
      await page.getByRole('button', { name: 'Piezas Cristal' }).click();
      const dir = process.env.VERIFY_SHOTS;
      if (dir) await page.screenshot({ path: `${dir}/selector-${theme}-${width}.png`, animations: 'disabled' });

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-board-palette', 'azul');
      if (mobile) await page.getByRole('button', { name: 'Abrir menú' }).click();
      await expect(page.getByRole('button', { name: 'Piezas Cristal' })).toHaveAttribute('aria-pressed', 'true');
      await openArchive(page);
      await navButton(page, 'Tablero de análisis').click();
      await page.getByRole('button', { name: /Cargar una partida/ }).click();
      await page.getByLabel('Pegar un PGN').fill('1. e4 e5 2. Nf3 Nc6 *');
      await page.getByRole('button', { name: 'Cargar PGN' }).click();

      await expect(page.locator('[data-square="d5"]')).toBeVisible();
      const colours = await page.evaluate(() =>
        ['d5', 'd4'].map(sq => {
          const square = document.querySelector(`[data-square="${sq}"]`)!;
          return [square, ...square.querySelectorAll('*')]
            .map(el => getComputedStyle(el).backgroundColor)
            .find(c => c !== 'rgba(0, 0, 0, 0)');
        })
      );
      expect(colours).toEqual(['rgb(234, 233, 210)', 'rgb(75, 115, 153)']);

      await page.locator('[data-square="d2"]').click();
      if (dir) {
        await page.locator('.board-frame').first().evaluate(el => el.scrollIntoView({ block: 'center' }));
        await page.screenshot({ path: `${dir}/azul-cristal-${theme}-${width}.png`, animations: 'disabled' });
      }
    });
  }
}
