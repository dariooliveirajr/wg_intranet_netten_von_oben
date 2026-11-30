// Szenario 3: Beitrag schreiben, Bilder, Tags, sofort veröffentlicht, Darstellung.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { erzeugePng, neueSeite, rahmen } from './helpers.js';

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
function heuteDeutsch() {
  const t = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'numeric', year: 'numeric' })
    .formatToParts(new Date()).map((p) => [p.type, p.value]));
  return `${Number(t.day)}. ${MONATE[Number(t.month) - 1]} ${t.year}`;
}

const TITEL = 'Putzplan fürs Treppenhaus';
const TEXT = [
  'Ein paar Regeln für den Herbst.',
  '',
  '## Wer wann dran ist',
  '',
  '- Montag: Alex',
  '- Dienstag: Robin',
  '',
  'Mehr dazu im [WG-Wiki](https://example.org/wiki).',
].join('\n');

describe('Beitrag schreiben und sofort veröffentlichen', () => {
  const z = rahmen({ before, after });
  const stand = {};

  test('Beitrag mit Bild, Cover und Tags wird sofort veröffentlicht', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Beitrag schreiben' }).click();
    await expect(page.getByRole('heading', { name: 'Neuer Beitrag', level: 1 })).toBeVisible();

    await page.getByLabel('Dein Name').fill('Alex');
    await page.getByLabel('Titel').fill(TITEL);
    await page.getByLabel('Text (Markdown)').fill(TEXT);
    await page.getByLabel('Tags').fill('Haushalt, Putzen');

    const png = erzeugePng(40, 30);
    await page.getByLabel('Bild einfügen').setInputFiles({ name: 'kuechenbild.png', mimeType: 'image/png', buffer: png });
    await expect(page.getByText('Bild eingefügt.')).toBeVisible();
    const text = await page.getByLabel('Text (Markdown)').inputValue();
    assert.match(text, /!\[kuechenbild\]\(\/uploads\/[a-f0-9]{32}\.png\)/);

    await page.getByLabel('Cover-Bild').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: erzeugePng(80, 40, [168, 32, 43]) });
    await expect(page.getByRole('img', { name: 'Vorschau des Cover-Bilds' })).toBeVisible();
    await expect(page.getByText('Cover-Bild hochgeladen.')).toBeVisible();

    // Live-Vorschau zeigt die Überschrift und die Tags werden erkannt
    const vorschau = page.getByRole('region', { name: 'Vorschau' });
    await expect(vorschau.getByRole('heading', { name: 'Wer wann dran ist', level: 3 })).toBeVisible();
    await expect(page.getByText('Erkannt: #haushalt #putzen')).toBeVisible();

    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    stand.slug = 'putzplan-fuers-treppenhaus';
    await expect(page).toHaveURL(`/blog/${stand.slug}`);
    await expect(page.getByRole('heading', { name: TITEL, level: 1 })).toBeVisible();
    assert.deepEqual(page.probleme, []);
    assert.deepEqual(page.dialoge, []);
    await page.context().close();
  });

  test('veröffentlichter Beitrag erscheint auf Startseite und in der Blog-Liste', async () => {
    const gast = await neueSeite(z.browser, z.stack);
    await gast.goto('/');
    const neu = gast.getByRole('region', { name: 'Neu im Blog' });
    await expect(neu.getByRole('heading', { name: TITEL, level: 3 })).toBeVisible();
    await expect(neu).toContainText('von Alex');
    await expect(neu.getByRole('link', { name: '#haushalt' })).toBeVisible();

    await gast.goto('/blog');
    await expect(gast.getByRole('heading', { name: TITEL, level: 2 })).toBeVisible();
    await expect(gast.getByText('1 Beitrag', { exact: true })).toBeVisible();
    await expect(gast.getByText('Ein paar Regeln für den Herbst.')).toBeVisible(); // Auszug
    await gast.getByRole('link', { name: TITEL, exact: true }).click();
    await expect(gast).toHaveURL(`/blog/${stand.slug}`);
    await gast.context().close();
  });

  test('Beitragsseite rendert Markdown, Bilder und deutsches Datum', async () => {
    const gast = await neueSeite(z.browser, z.stack);
    await gast.goto(`/blog/${stand.slug}`);
    await expect(gast).toHaveTitle(`${TITEL} – Die Netten von Oben`);
    await expect(gast.getByRole('heading', { name: TITEL, level: 1 })).toBeVisible();
    await expect(gast.getByRole('heading', { level: 1 })).toHaveCount(1);
    // "##" im Text wird h3? Der Beitragstitel ist h1, der Versatz macht "##" zu h3.
    const artikel = gast.locator('.artikel');
    await expect(artikel.getByRole('heading', { name: 'Wer wann dran ist' })).toBeVisible();
    await expect(artikel.getByRole('list').getByRole('listitem')).toHaveCount(2);
    await expect(artikel.getByRole('listitem').first()).toContainText('Montag: Alex');
    const link = artikel.getByRole('link', { name: 'WG-Wiki' });
    assert.equal(await link.getAttribute('href'), 'https://example.org/wiki');
    assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');

    const bild = artikel.getByRole('img', { name: 'kuechenbild' });
    await expect(bild).toBeVisible();
    await expect.poll(() => bild.evaluate((i) => i.complete && i.naturalWidth === 40), 'Bild geladen');
    const cover = gast.locator('img.beitrag__cover');
    await expect(cover).toBeVisible();
    await expect.poll(() => cover.evaluate((i) => i.complete && i.naturalWidth === 80), 'Cover geladen');

    await expect(gast.getByText('Von Alex')).toBeVisible();
    const zeit = gast.locator('header time').first();
    assert.equal((await zeit.textContent()).trim(), heuteDeutsch());
    assert.match(await zeit.getAttribute('datetime'), /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(gast.probleme, []);
    await gast.context().close();
  });
});
