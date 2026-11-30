// Szenario 9: Screenshots der Hauptseiten (Desktop und Handy) nach e2e/screenshots/ (nicht im Git).
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from './erwartung.js';
import { DESKTOP, HANDY, SCREENSHOTS, api, beitragAnlegen, erzeugePng, neueSeite, rahmen, tokenSetzen } from './helpers.js';

describe('Screenshots', () => {
  const z = rahmen({ before, after });
  const stand = {};

  before(async () => {
    mkdirSync(SCREENSHOTS, { recursive: true });
    const hoch = async (png) => (await api(z.stack, 'POST', '/api/uploads', { roh: png, typ: 'image/png' })).daten.url;
    const cover = await hoch(erzeugePng(800, 400, [95, 169, 166]));
    const bild = await hoch(erzeugePng(600, 300, [209, 167, 101]));
    stand.post = await beitragAnlegen(z.stack, {
      authorName: 'Alex',
      title: 'Plenum am Donnerstag: Putzplan, Küche und das kaputte Fahrrad im Flur',
      tags: ['plenum', 'haushalt', 'küche'], coverImage: cover,
      body: `Kurzer Überblick, was wir besprechen wollen.\n\n## Putzplan\n\n- Bad: alle zwei Wochen, im Wechsel\n- Treppenhaus: Samstag\n- Küche: jeden Tag ein bisschen\n\n![Skizze vom neuen Putzplan](${bild})\n\n## Fahrrad im Flur\n\nDas Rad steht seit **drei Wochen** dort. Bitte [melde Dich](/blog), wenn es Deins ist.\n\n> Ordnung ist das halbe Leben, die andere Hälfte ist Chaos.\n\n1. Rad abholen\n2. Flur fegen`,
    });
    const titel = ['Rezept: Linsensuppe für zwölf', 'Wer hat die letzte Milch getrunken?', 'Demo am Samstag: Wir gehen hin', 'WLAN-Passwort geändert', 'Einkaufsliste für den Gartentisch'];
    for (const t of titel) await beitragAnlegen(z.stack, { authorName: 'Robin', title: t, body: `${t}. Ein kurzer Text, damit die Karte einen Auszug hat und man sieht, wie lange Zeilen umbrechen.`, tags: ['alltag'], coverImage: t.startsWith('Rezept') ? cover : null });
  });

  /** Lädt lazy Bilder, wartet auf alle Bilder und Schriften und macht den Screenshot. */
  async function foto(page, name, bereit) {
    await bereit();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { for (const i of document.images) i.loading = 'eager'; });
    await expect.poll(() => page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)), `Bilder geladen (${name})`);
    await page.evaluate(() => document.fonts.ready);
    const datei = join(SCREENSHOTS, `${name}.png`);
    await page.screenshot({ path: datei, fullPage: true, animations: 'disabled' });
    assert.ok(statSync(datei).size > 5_000, `${name}: Screenshot ist verdächtig klein`);
  }

  for (const [gerät, viewport] of [['desktop', DESKTOP], ['handy', HANDY]]) {
    test(`Hauptseiten als Screenshots (${gerät})`, async () => {
      const page = await neueSeite(z.browser, z.stack, { viewport });
      const gesehen = (name) => page.getByRole('heading', { name });
      await page.goto('/');
      await foto(page, `${gerät}-start`, () => gesehen('Unsere Haltung').waitFor());
      await page.goto('/blog');
      await foto(page, `${gerät}-blog`, () => page.getByRole('heading', { name: /Plenum am Donnerstag/ }).waitFor());
      // Beitrag ohne Bearbeiten-Rechte (Besucher)
      await page.goto(`/blog/${stand.post.slug}`);
      await foto(page, `${gerät}-beitrag-ohne-rechte`, () => page.getByRole('img', { name: 'Skizze vom neuen Putzplan' }).waitFor());
      await page.goto('/gibt-es-nicht');
      await foto(page, `${gerät}-404`, () => gesehen('Hier ist nichts').waitFor());

      // Editor, leer und mit Hinweis
      await page.goto('/editor');
      await foto(page, `${gerät}-editor-neu`, () => page.getByLabel('Dein Name').waitFor());

      // Beitrag mit Bearbeiten-Rechten (Token im Browser) und Editor eines bestehenden Beitrags
      await tokenSetzen(page, stand.post.id, stand.post.editToken);
      await page.goto(`/blog/${stand.post.slug}`);
      await foto(page, `${gerät}-beitrag-mit-rechten`, () => page.getByRole('button', { name: 'Löschen' }).waitFor());
      await page.goto(`/editor/${stand.post.slug}`);
      await foto(page, `${gerät}-editor`, async () => { await expect.poll(async () => (await page.getByLabel('Titel').inputValue()) !== '', 'Formular geladen'); });

      // Footer mit geöffnetem Moderationsformular
      await page.goto('/blog');
      await page.getByRole('contentinfo').getByRole('button', { name: 'Moderation', exact: true }).click();
      await page.getByLabel('Moderationspasswort').waitFor();
      await foto(page, `${gerät}-footer-moderation`, async () => {});
      await page.context().close();
    });
  }
});
