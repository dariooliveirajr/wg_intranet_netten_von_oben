// Szenario 5b: Moderation per gemeinsamem Passwort (Footer), auch ausgeschaltet.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { ADMIN_PASSWORT, api, apiModeration, beitragAnlegen, moderationAnmelden, neueSeite, rahmen } from './helpers.js';

describe('Moderation', () => {
  const z = rahmen({ before, after });
  const stand = {};

  before(async () => {
    stand.fremd = await beitragAnlegen(z.stack, { authorName: 'Gast', title: 'Unpassender Beitrag', body: 'Das muss weg.' });
    stand.zweiter = await beitragAnlegen(z.stack, { authorName: 'Gast', title: 'Auch unpassend', body: 'Noch einer.' });
  });

  test('Footer zeigt „Moderation“ als kleinen Link; falsches Passwort wird abgewiesen', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto(`/blog/${stand.fremd.slug}`);
    await expect(page.getByRole('heading', { name: 'Unpassender Beitrag', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Löschen' })).toHaveCount(0);

    await moderationAnmelden(page, 'falsches-passwort');
    await expect(page.getByRole('alert')).toContainText('Das Passwort ist falsch.');
    await expect(page.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
    await page.context().close();
  });

  test('mit Passwort: fremde Beiträge bearbeiten und löschen, Sitzung übersteht Reload, Abmelden', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto(`/blog/${stand.fremd.slug}`);
    await expect(page.getByRole('heading', { name: 'Unpassender Beitrag', level: 1 })).toBeVisible();
    await page.getByRole('contentinfo').getByRole('button', { name: 'Moderation', exact: true }).click();
    await page.getByLabel('Moderationspasswort').fill(ADMIN_PASSWORT);
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await expect(page.getByText('Moderation ist aktiv')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Bearbeiten' })).toBeVisible();

    // Reload: Cookie trägt die Sitzung (kein Token im Browser)
    await page.reload();
    await expect(page.getByText('Moderation ist aktiv')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Löschen' })).toBeVisible();
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('wg-edit-token:')).length), 0);

    // bearbeiten
    await page.goto(`/blog/${stand.zweiter.slug}`);
    await page.getByRole('link', { name: 'Bearbeiten' }).click();
    await expect.poll(async () => (await page.getByLabel('Titel').inputValue()) === 'Auch unpassend', 'Formular vorbelegt');
    await page.getByLabel('Text (Markdown)').fill('Von der Moderation entschärft.');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    // Erst auf der Beitragsseite prüfen: Im Editor steht der Text zweimal (Textfeld und Vorschau).
    await expect(page).toHaveURL(`/blog/${stand.zweiter.slug}`);
    await expect(page.getByRole('article').getByText('Von der Moderation entschärft.')).toBeVisible();

    // löschen
    await page.goto(`/blog/${stand.fremd.slug}`);
    await page.getByRole('button', { name: 'Löschen' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Ja, löschen' }).click();
    await expect(page).toHaveURL('/blog');
    assert.equal((await api(z.stack, 'GET', `/api/posts/${stand.fremd.slug}`)).status, 404);

    // abmelden: Buttons verschwinden
    await page.goto(`/blog/${stand.zweiter.slug}`);
    await page.getByRole('button', { name: 'Moderation beenden' }).click();
    await expect(page.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
    await expect(page.getByRole('contentinfo').getByRole('button', { name: 'Moderation', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
    assert.deepEqual(page.dialoge, []);
    await page.context().close();
  });

  test('API: Moderations-Cookie erlaubt Löschen ohne Token, falsches Passwort 401', async () => {
    const p = await beitragAnlegen(z.stack, { authorName: 'Gast', title: 'Per API moderiert' });
    const bad = await fetch(`${z.stack.baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'nein' }) });
    assert.equal(bad.status, 401);
    assert.equal((await api(z.stack, 'DELETE', `/api/posts/${p.id}`)).status, 403);
    const cookie = await apiModeration(z.stack);
    assert.equal((await api(z.stack, 'GET', '/api/auth/me', { cookie })).daten.admin, true);
    assert.equal((await api(z.stack, 'DELETE', `/api/posts/${p.id}`, { cookie })).status, 204);
  });
});

describe('Moderation ausgeschaltet', () => {
  const z = rahmen({ before, after, app: { adminPassword: null } });

  test('kein Moderations-Link im Footer, Login antwortet 404 mit deutscher Meldung', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/');
    await expect(page.getByRole('contentinfo')).toContainText('Gemalt, gebaut');
    await expect(page.getByRole('contentinfo').getByRole('button', { name: 'Moderation' })).toHaveCount(0);
    await expect(page.getByText('Moderation', { exact: true })).toHaveCount(0);
    const res = await api(z.stack, 'POST', '/api/auth/login', { json: { password: 'egal' } });
    assert.equal(res.status, 404);
    assert.match(res.daten.error, /Moderation/);
    assert.deepEqual((await api(z.stack, 'GET', '/api/auth/me')).daten, { admin: false, moderation: false });
    await page.context().close();
  });
});
