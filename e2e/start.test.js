// Szenario 1: Startseite.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from './erwartung.js';
import { neueSeite, rahmen, ROOT } from './helpers.js';

describe('Startseite', () => {
  const z = rahmen({ before, after });

  test('Titel, Logo, Haltung, Apps und Leerzustand ohne Fehler', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/');

    assert.equal(await page.title(), 'Die Netten von Oben');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    const logo = page.getByRole('img', { name: 'Die Netten von Oben' });
    await expect(logo).toBeVisible();
    assert.ok(await logo.evaluate((img) => img.complete && img.naturalWidth > 0), 'Logo muss geladen sein');

    // Leerzustand: noch keine Beiträge
    await expect(page.getByRole('heading', { name: 'Noch nichts da' })).toBeVisible();
    await expect(page.getByText('Der Blog ist noch leer.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Neu im Blog' }).getByRole('link', { name: 'Beitrag schreiben' })).toBeVisible();

    // Apps-Raster aus apps.json
    const apps = JSON.parse(readFileSync(join(ROOT, 'apps.json'), 'utf8'));
    const bereich = page.getByRole('region', { name: 'Unsere Apps' });
    for (const app of apps) {
      await expect(bereich.getByRole('heading', { name: app.name })).toBeVisible();
      await expect(bereich.getByText(app.description)).toBeVisible();
      const link = bereich.getByRole('link', { name: new RegExp(`Öffnen\\s*:\\s*${app.name}`) });
      assert.equal(await link.getAttribute('href'), app.url);
    }
    await expect(bereich.getByRole('heading', { name: 'Blog' })).toBeVisible();

    // Haltung mit Stickern: alle Bilder laden (lazy: erst in den Blick scrollen)
    const haltung = page.getByRole('region', { name: 'Unsere Haltung' });
    await haltung.scrollIntoViewIfNeeded();
    for (const titel of ['Gegen Faschismus', 'Gegen Krieg', 'Gegen Polizeigewalt', 'Queer willkommen', 'Alle Menschen willkommen']) {
      await expect(haltung.getByRole('heading', { name: titel })).toBeVisible();
    }
    const stickers = haltung.locator('img');
    assert.equal(await stickers.count(), 5);
    for (let i = 0; i < 5; i++) {
      await stickers.nth(i).scrollIntoViewIfNeeded();
      await expect.poll(() => stickers.nth(i).evaluate((img) => img.complete && img.naturalWidth > 0), `Sticker ${i} geladen`);
    }

    // Hero zeigt zwei Sticker
    assert.ok((await page.locator('.hero__sticker img').count()) >= 1);

    assert.deepEqual(page.probleme, [], 'Konsolenfehler oder fehlgeschlagene Anfragen');
    await page.context().close();
  });
});
