// Szenario 2: Login falsch/richtig, Logout, geschützte Seiten.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { anmelden, neueSeite, rahmen } from './helpers.js';

describe('Anmeldung', () => {
  const z = rahmen({ before, after });

  test('falsches Passwort zeigt Fehler und bleibt auf dem Login', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Anmelden', level: 1 })).toBeVisible();
    await page.getByLabel('Name').fill(z.stack.a.name);
    await page.getByLabel('Passwort').fill('falsches-passwort');
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.getByRole('alert')).toContainText('Name oder Passwort ist falsch.');
    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Anmelden' })).toBeVisible(); // Nav zeigt weiter „Anmelden“
    await page.context().close();
  });

  test('Anmelden mit richtigen Daten, Sitzung übersteht Reload, Abmelden', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await anmelden(page, z.stack.a);
    await expect(page).toHaveURL('/meine-beitraege');
    await expect(page.getByRole('button', { name: /Abmelden/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Meine Beiträge' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: /Abmelden/ })).toBeVisible();

    await page.getByRole('button', { name: /Abmelden/ }).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Anmelden' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Abmelden/ })).toBeHidden();

    // Cookie ist wirklich weg: nach Reload bleibt man abgemeldet
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Anmelden' })).toBeVisible();
    await page.context().close();
  });

  test('geschützte Seiten verlangen den Login und führen danach zurück', async () => {
    const page = await neueSeite(z.browser, z.stack);
    for (const pfad of ['/meine-beitraege', '/editor']) {
      await page.goto(pfad);
      await expect(page.getByRole('heading', { name: 'Bitte melde Dich an' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Meine Beiträge', level: 1 })).toBeHidden();
    }
    // Direktaufruf des Editors für einen Beitrag, ebenfalls geschützt
    await page.goto('/editor/1');
    await expect(page.getByRole('heading', { name: 'Bitte melde Dich an' })).toBeVisible();

    // „Zum Login“ führt nach dem Anmelden zurück zur ursprünglichen Seite
    await page.goto('/editor');
    await page.getByRole('link', { name: 'Zum Login' }).click();
    await expect(page).toHaveURL('/login?weiter=%2Feditor');
    await page.getByLabel('Name').fill(z.stack.a.name);
    await page.getByLabel('Passwort').fill(z.stack.a.password);
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await expect(page).toHaveURL('/editor');
    await expect(page.getByRole('heading', { name: 'Neuer Beitrag', level: 1 })).toBeVisible();
    await page.context().close();
  });

  test('geschützte API-Endpunkte antworten ohne Sitzung mit 401', async () => {
    for (const [methode, pfad] of [['GET', '/api/my/posts'], ['POST', '/api/auth/logout']]) {
      const res = await fetch(`${z.stack.baseUrl}${pfad}`, { method: methode, headers: { 'Content-Type': 'application/json' }, body: methode === 'POST' ? '{}' : undefined });
      assert.equal(res.status, 401, `${methode} ${pfad}`);
    }
  });
});
