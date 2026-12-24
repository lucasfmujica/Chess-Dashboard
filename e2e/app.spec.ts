import { test, expect, navButton, openArchive } from './fixtures';

test.describe('Chess Dashboard - Core Functionality', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('should load the dashboard homepage', async ({ page }) => {
    await expect(page).toHaveTitle(/Jaque\+/);
    await expect(page.getByRole('heading', { level: 1, name: 'Hoy / Gimnasio' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();
  });

  test('should open on Hoy / Gimnasio by default', async ({ page }) => {
    await expect(navButton(page, 'Hoy / Gimnasio')).toHaveAttribute('aria-current', 'page');
  });

  test('should navigate between tabs', async ({ page }) => {
    await openArchive(page);
    for (const tab of ['Progreso 1950', 'Torneos', 'Repertorio', 'Plan de entrenamiento']) {
      await navButton(page, tab).click();
      await expect(navButton(page, tab)).toHaveAttribute('aria-current', 'page');
      await expect(navButton(page, 'Hoy / Gimnasio')).not.toHaveAttribute('aria-current', 'page');
    }
  });

  test('should keep Más / Archivo closed until opened, and open it when a tab inside is active', async ({ page }) => {
    const toggle = page.getByRole('button', { name: /Más \/ Archivo/ });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(navButton(page, 'Resumen')).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await navButton(page, 'Resumen').click();
    await page.reload();
    // La pestaña activa se recuerda y su grupo se abre solo.
    await expect(navButton(page, 'Resumen')).toHaveAttribute('aria-current', 'page');
  });

  test('should keep the 3 core items in Principal and put Woodpecker under Más / Archivo', async ({ page }) => {
    for (const tab of ['Hoy / Gimnasio', 'Partidas largas', 'Progreso 1950']) {
      await expect(navButton(page, tab)).toBeVisible();
    }
    // La tarjeta vive en Hoy; la entrada de navegación, solo dentro de Más / Archivo.
    await expect(page.getByRole('heading', { name: 'Woodpecker' })).toBeVisible();
    await expect(navButton(page, 'Woodpecker y Tu set')).toBeHidden();

    await openArchive(page);
    await navButton(page, 'Woodpecker y Tu set').click();
    await expect(navButton(page, 'Woodpecker y Tu set')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Armar mi set' })).toBeVisible();
  });

  test('should filter games (OTB, Online, All)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });

    const otb = page.getByRole('button', { name: 'Mostrar solo partidas de torneo' });
    const online = page.getByRole('button', { name: 'Mostrar solo partidas online' });
    const all = page.getByRole('button', { name: 'Mostrar todas las partidas' });

    for (const selected of [online, all, otb]) {
      await selected.click();
      await expect(selected).toHaveAttribute('aria-pressed', 'true');
      for (const other of [otb, online, all].filter(b => b !== selected)) {
        await expect(other).toHaveAttribute('aria-pressed', 'false');
      }
    }
  });

  test('should toggle sidebar collapse', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });

    await page.getByRole('button', { name: 'Colapsar barra lateral' }).click();
    const expand = page.getByRole('button', { name: 'Expandir barra lateral' });
    await expect(expand).toBeVisible();

    await expand.click();
    await expect(page.getByRole('button', { name: 'Colapsar barra lateral' })).toBeVisible();
  });

  test('should open and close the mobile menu', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const overview = navButton(page, 'Hoy / Gimnasio');

    await page.getByRole('button', { name: 'Abrir menú' }).click();
    await expect(overview).toBeInViewport();

    await page.getByRole('button', { name: 'Cerrar menú' }).click();
    await expect(overview).not.toBeInViewport();
  });
});
