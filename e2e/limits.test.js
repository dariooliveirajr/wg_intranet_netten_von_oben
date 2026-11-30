// Szenario 10: Missbrauchsschutz: Rate-Limit für Beiträge und Uploads, Obergrenze für Bilder.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { api, beitragAnlegen, erzeugePng, neueSeite, rahmen } from './helpers.js';

describe('Rate-Limit', () => {
  const z = rahmen({ before, after, app: { postsMaxPerHour: 2, uploadsMaxPerHour: 2 } });

  test('Beiträge: der dritte wird mit freundlicher Meldung abgewiesen, der Text bleibt im Formular', async () => {
    await beitragAnlegen(z.stack, { title: 'Eins' });
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/editor');
    await page.getByLabel('Dein Name').fill('Alex');
    await page.getByLabel('Titel').fill('Zwei');
    await page.getByLabel('Text (Markdown)').fill('Zweiter Beitrag.');
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(page.getByRole('heading', { name: 'Zwei', level: 1 })).toBeVisible();

    await page.goto('/editor');
    await page.getByLabel('Dein Name').fill('Alex');
    await page.getByLabel('Titel').fill('Drei');
    await page.getByLabel('Text (Markdown)').fill('Dritter Beitrag, zu viel.');
    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(page.getByRole('alert')).toContainText('sehr viele Beiträge');
    await expect(page).toHaveURL('/editor');
    assert.equal(await page.getByLabel('Text (Markdown)').inputValue(), 'Dritter Beitrag, zu viel.');
    assert.equal((await api(z.stack, 'GET', '/api/posts')).daten.total, 2);

    // Lesen bleibt frei (eigene Seite, weil das Formular ungespeicherten Text hat)
    await page.context().close();
    const leser = await neueSeite(z.browser, z.stack);
    await leser.goto('/blog');
    await expect(leser.getByRole('heading', { name: 'Zwei', level: 2 })).toBeVisible();
    await leser.context().close();
  });

  test('Uploads: eigenes Limit pro Stunde (429 mit Retry-After)', async () => {
    const klein = erzeugePng(4, 4);
    const hoch = (buf) => api(z.stack, 'POST', '/api/uploads', { roh: buf, typ: 'image/png' });
    assert.equal((await hoch(klein)).status, 201);
    assert.equal((await hoch(klein)).status, 201);
    const dritter = await hoch(klein);
    assert.equal(dritter.status, 429);
    assert.ok(Number(dritter.headers.get('retry-after')) >= 1);
  });
});

describe('Upload-Obergrenze', () => {
  const BILD = erzeugePng(30, 30); // 96 Bytes
  const z = rahmen({ before, after, app: { uploadDirMaxBytes: BILD.length + 20 } }); // genau ein Bild passt

  test('ist der Speicher voll, zeigt der Editor die Meldung und Beiträge gehen weiter', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/editor');
    await page.getByLabel('Bild einfügen').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: BILD });
    await expect(page.getByText('Bild eingefügt.')).toBeVisible();
    await page.getByLabel('Bild einfügen').setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: BILD });
    await expect(page.getByRole('alert')).toContainText('Speicher');
    assert.equal((await api(z.stack, 'POST', '/api/uploads', { roh: BILD, typ: 'image/png' })).status, 507);
    assert.equal((await beitragAnlegen(z.stack, { title: 'Ohne Bild' })).slug, 'ohne-bild');
    await page.context().close();
  });
});
