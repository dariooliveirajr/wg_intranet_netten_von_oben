// Szenario 4: Schadcode in Beiträgen bleibt Text und läuft nicht.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { expect } from './erwartung.js';
import { beitragAnlegen, neueSeite, rahmen } from './helpers.js';

const TITEL = `<script>window.__xss='titel'</script> Hallo <img src=x onerror="window.__xss='titel-img'">`;
const NAME = '<img src=x onerror=__xss=1>'; // höchstens 40 Zeichen
const TEXT = [
  `<script>window.__xss='script'</script>`,
  '',
  `<img src=x onerror="window.__xss='onerror'">`,
  '',
  `[Klick mich](javascript:window.__xss='link')`,
  '',
  `![Bild](javascript:window.__xss='bild')`,
  '',
  `[Daten](data:text/html,<script>window.__xss='data'</script>)`,
  '',
  `<b onmouseover="window.__xss='hover'">fett?</b> und **echtes Fett**`,
].join('\n');

/** Prüft, dass in einem Container nichts Aktives steckt. */
async function pruefeInert(page, container) {
  const befund = await container.evaluate((el) => ({
    skripte: el.querySelectorAll('script').length,
    handler: [...el.querySelectorAll('*')].filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name))).length,
    gefaehrlicheLinks: [...el.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => /^\s*(javascript|data|vbscript):/i.test(h)),
    gefaehrlicheBilder: [...el.querySelectorAll('img')].map((i) => i.getAttribute('src')).filter((s) => !/^(\/|https?:)/i.test(s || '')),
    iframes: el.querySelectorAll('iframe,object,embed').length,
  }));
  assert.deepEqual(befund, { skripte: 0, handler: 0, gefaehrlicheLinks: [], gefaehrlicheBilder: [], iframes: 0 });
}

describe('XSS', () => {
  const z = rahmen({ before, after });
  const stand = {};

  test('Editor-Vorschau und gespeicherter Beitrag zeigen Schadcode nur als Text', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto('/editor');
    await page.getByLabel('Dein Name').fill(NAME);
    await page.getByLabel('Titel').fill(TITEL);
    await page.getByLabel('Text (Markdown)').fill(TEXT);

    const vorschau = page.locator('.editor__vorschau .artikel');
    await expect(vorschau).toContainText("<script>window.__xss='script'</script>");
    await pruefeInert(page, vorschau);

    await page.getByRole('button', { name: 'Veröffentlichen' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Hallo');
    stand.url = new URL(page.url()).pathname;

    const artikel = page.locator('.artikel');
    await expect(artikel).toContainText("<script>window.__xss='script'</script>");
    await expect(artikel).toContainText('onerror=');
    await expect(artikel.locator('strong')).toContainText('echtes Fett');
    await pruefeInert(page, page.locator('main'));
    // der Titel steht als Text im h1, der Autorname als Text in der Zeile darunter
    assert.equal((await page.getByRole('heading', { level: 1 }).textContent()), TITEL);
    await expect(page.locator('.beitrag__meta')).toContainText(NAME);
    assert.equal(await page.locator('.beitrag__meta img, .beitrag__meta script').count(), 0);
    assert.equal(await page.evaluate(() => window.__xss), undefined);

    // Klick auf den (entschärften) Link und Maus über den Text lösen nichts aus
    const kaputt = artikel.getByText('Klick mich');
    await kaputt.click();
    await kaputt.hover();
    assert.equal(await page.evaluate(() => window.__xss), undefined, 'kein Skript darf gelaufen sein');
    assert.deepEqual(page.dialoge, []);
    await page.context().close();
  });

  test('Besucher: Beitragsseite, Liste, Startseite und Verlauf bleiben inert', async () => {
    const gast = await neueSeite(z.browser, z.stack);
    await gast.addInitScript(() => { window.alert = () => { window.__alert = true; }; });
    for (const pfad of [stand.url, '/blog', '/']) {
      await gast.goto(pfad);
      await expect(gast.getByText('Hallo').first()).toBeVisible();
      await expect(gast.getByText(NAME, { exact: false }).first()).toBeVisible(); // Autorname als sichtbarer Text
      await pruefeInert(gast, gast.locator('main'));
      assert.equal(await gast.evaluate(() => window.__xss), undefined, `__xss auf ${pfad}`);
      assert.equal(await gast.evaluate(() => window.__alert), undefined, `alert auf ${pfad}`);
    }
    await gast.goto(stand.url);
    await expect(gast).toHaveTitle(`${TITEL} – Die Netten von Oben`);
    assert.deepEqual(gast.dialoge, []);

    // CSP als zweite Verteidigungslinie
    const res = await fetch(`${z.stack.baseUrl}/`);
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    await gast.context().close();
  });

  test('Schadcode im Autornamen und Titel über die API: ebenfalls nur Text, Name wird nicht zu HTML', async () => {
    const p = await beitragAnlegen(z.stack, { authorName: '<b onmouseover=alert(1)>Fett</b>', title: '<i>Kursiv</i> & "Anführung"', body: 'Text.' });
    assert.equal(p.author, '<b onmouseover=alert(1)>Fett</b>');
    const gast = await neueSeite(z.browser, z.stack);
    await gast.goto(`/blog/${p.slug}`);
    await expect(gast.getByRole('heading', { level: 1 })).toContainText('<i>Kursiv</i>');
    await expect(gast.locator('.beitrag__meta')).toContainText('<b onmouseover=alert(1)>Fett</b>');
    assert.equal(await gast.locator('main b, main i').count(), 0);
    await gast.goto('/blog');
    await expect(gast.getByText('<b onmouseover=alert(1)>Fett</b>').first()).toBeVisible();
    assert.equal(await gast.locator('main b, main i').count(), 0);
    assert.deepEqual(gast.dialoge, []);
    await gast.context().close();
  });

  test('Schadcode in Tags und Suche wird nicht ausgeführt', async () => {
    const page = await neueSeite(z.browser, z.stack);
    await page.goto(`/blog?q=${encodeURIComponent('<img src=x onerror="window.__xss=1">')}&tag=${encodeURIComponent('<script>window.__xss=2</script>')}`);
    await expect(page.getByRole('heading', { name: 'Nichts gefunden' })).toBeVisible();
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.equal(await page.locator('main img[onerror], main script').count(), 0);
    assert.deepEqual(page.dialoge, []);
    await page.context().close();
  });
});
