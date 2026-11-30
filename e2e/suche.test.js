// Szenario 6: Suche, Tag-Filter, Paginierung (mehr als 10 Beiträge).
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { apiAnmelden, beitragAnlegen, neueSeite, rahmen } from './helpers.js';

const ANZAHL = 23;
const nr = (i) => String(i).padStart(2, '0');

describe('Suche, Tags, Paginierung', () => {
  const z = rahmen({ before, after });

  before(async () => {
    const cookie = await apiAnmelden(z.stack, z.stack.a);
    for (let i = 1; i <= ANZAHL; i++) {
      await beitragAnlegen(z.stack, cookie, {
        title: `Beitrag ${nr(i)}`,
        body: i === 7 ? 'Heute gibt es Kürbissuppe mit Brot.' : `Text von Beitrag ${nr(i)}.`,
        tags: i % 2 === 1 ? ['kochen', 'alltag'] : ['alltag'],
        published: true,
      });
    }
    await beitragAnlegen(z.stack, cookie, { title: 'Unveröffentlicht', body: 'Kürbissuppe im Entwurf.', tags: ['kochen'], published: false });
  });

  test('Paginierung: 10 pro Seite, vorwärts, rückwärts, Deep-Link', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/blog');
    await expect(page.getByText(`${ANZAHL} Beiträge`, { exact: true })).toBeVisible();
    const karten = page.locator('article.post-karte');
    await expect(karten).toHaveCount(10);
    await expect(karten.first().getByRole('heading')).toContainText(`Beitrag ${nr(ANZAHL)}`); // neueste zuerst
    await expect(karten.last().getByRole('heading')).toContainText(`Beitrag ${nr(ANZAHL - 9)}`);

    const seiten = page.getByRole('navigation', { name: 'Seiten' });
    await expect(seiten.getByRole('link', { name: 'Seite 1' })).toHaveAttribute('aria-current', 'page');
    await expect(seiten.getByText('← Neuer')).toHaveAttribute('aria-disabled', 'true');

    await seiten.getByRole('link', { name: 'Älter →' }).click();
    await expect(page).toHaveURL('/blog?page=2');
    await expect(karten.first().getByRole('heading')).toContainText(`Beitrag ${nr(ANZAHL - 10)}`);
    await expect(karten).toHaveCount(10);
    await expect(seiten.getByRole('link', { name: 'Seite 2' })).toHaveAttribute('aria-current', 'page');

    await seiten.getByRole('link', { name: 'Seite 3' }).click();
    await expect(page).toHaveURL('/blog?page=3');
    await expect(karten).toHaveCount(3);
    await expect(karten.last().getByRole('heading')).toContainText('Beitrag 01');
    await expect(seiten.getByText('Älter →')).toHaveAttribute('aria-disabled', 'true');

    await seiten.getByRole('link', { name: '← Neuer' }).click();
    await expect(page).toHaveURL('/blog?page=2');
    await page.goBack();
    await expect(page).toHaveURL('/blog?page=3');
    await expect(karten).toHaveCount(3);

    // Deep-Link mit Seitenzahl lädt direkt die richtige Seite
    await page.goto('/blog?page=3');
    await expect(karten).toHaveCount(3);
    await page.context().close();
  });

  test('Suche in Titel und Text, Leerergebnis, Zurücksetzen, Sonderzeichen', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/blog');
    const karten = page.locator('article.post-karte');
    await expect(karten).toHaveCount(10);

    await page.getByLabel('Suche im Blog').fill('Kürbissuppe');
    await page.getByRole('button', { name: 'Suchen' }).click();
    await expect(page).toHaveURL(`/blog?q=${encodeURIComponent('Kürbissuppe')}`);
    await expect(page.getByText('1 Beitrag zu „Kürbissuppe“', { exact: true })).toBeVisible();
    await expect(karten).toHaveCount(1);
    await expect(karten.first().getByRole('heading')).toContainText('Beitrag 07');
    await expect(page.getByText('Unveröffentlicht')).toHaveCount(0); // Entwurf taucht nicht auf

    // Suche im Titel, Groß-/Kleinschreibung egal
    await page.getByLabel('Suche im Blog').fill('beitrag 2');
    await page.getByRole('button', { name: 'Suchen' }).click();
    await expect(page.getByText('4 Beiträge zu „beitrag 2“', { exact: true })).toBeVisible(); // 20 bis 23
    await expect(karten).toHaveCount(4);

    await page.getByLabel('Suche im Blog').fill('gibtesnicht');
    await page.getByRole('button', { name: 'Suchen' }).click();
    await expect(page.getByRole('heading', { name: 'Nichts gefunden' })).toBeVisible();
    await page.getByRole('link', { name: 'Alle Beiträge zeigen' }).click();
    await expect(page).toHaveURL('/blog');
    await expect(karten).toHaveCount(10);
    await expect.poll(async () => (await page.getByLabel('Suche im Blog').inputValue()) === '', 'Suchfeld geleert');

    // Prozentzeichen ist kein Platzhalter
    await page.getByLabel('Suche im Blog').fill('%');
    await page.getByRole('button', { name: 'Suchen' }).click();
    await expect(page.getByRole('heading', { name: 'Nichts gefunden' })).toBeVisible();

    // Suche per Enter in einem Deep-Link mit Vorbelegung
    await page.goto(`/blog?q=${encodeURIComponent('Kürbissuppe')}`);
    await expect.poll(async () => (await page.getByLabel('Suche im Blog').inputValue()) === 'Kürbissuppe', 'Suchfeld vorbelegt');
    await expect(karten).toHaveCount(1);
    assert.deepEqual(page.dialoge, []);
    await page.context().close();
  });

  test('Tag-Filter per Klick, mit Paginierung, kombiniert mit Suche, entfernen', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/blog');
    const karten = page.locator('article.post-karte');
    await expect(karten).toHaveCount(10);

    await karten.first().getByRole('link', { name: '#kochen' }).click(); // Beitrag 23 ist ungerade
    await expect(page).toHaveURL('/blog?tag=kochen');
    await expect(page.getByText('12 Beiträge mit #kochen', { exact: true })).toBeVisible();
    await expect(page.getByText('Gefiltert nach')).toBeVisible();
    await expect(karten).toHaveCount(10);
    for (const t of await karten.getByRole('list', { name: 'Tags' }).allTextContents()) assert.match(t, /#kochen/);

    // Seite 2 behält den Filter
    await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Seite 2' }).click();
    await expect(page).toHaveURL('/blog?tag=kochen&page=2');
    await expect(karten).toHaveCount(2);

    // Kombination mit Suche
    await page.goto('/blog?tag=kochen');
    await page.getByLabel('Suche im Blog').fill('Kürbissuppe');
    await page.getByRole('button', { name: 'Suchen' }).click();
    await expect(page).toHaveURL(`/blog?q=${encodeURIComponent('Kürbissuppe')}&tag=kochen`);
    await expect(page.getByText('1 Beitrag zu „Kürbissuppe“ mit #kochen', { exact: true })).toBeVisible();

    // Filter entfernen behält die Suche
    await page.getByRole('link', { name: 'Filter entfernen' }).click();
    await expect(page).toHaveURL(`/blog?q=${encodeURIComponent('Kürbissuppe')}`);
    await expect(page.getByText('Gefiltert nach')).toHaveCount(0);

    // Tag ohne Treffer, Großschreibung wird wie im Server normalisiert
    await page.goto('/blog?tag=gibtesnicht');
    await expect(page.getByRole('heading', { name: 'Nichts gefunden' })).toBeVisible();
    await page.goto('/blog?tag=KOCHEN');
    await expect(page.getByText('12 Beiträge mit #KOCHEN', { exact: true })).toBeVisible();
    await page.context().close();
  });
});
