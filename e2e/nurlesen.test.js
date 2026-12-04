// Nur-Lese-Ansicht (ADR 0012): Export aus einem echten Backend, Build mit --readonly, ausgeliefert wie von
// Cloudflare Pages (statisch, unbekannte Pfade → index.html). Keine einzige Anfrage an /api.
import { before, after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import http from 'node:http';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { expect } from './erwartung.js';
import { DESKTOP, HANDY, ROOT, SCREENSHOTS, api, beitragAnlegen, erzeugePng, neueSeite, startBrowser, startStack } from './helpers.js';
import { exportSnapshot } from '../server/export.js';

const run = promisify(execFile);
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain' };

function statischerServer(dir) {
  const server = http.createServer(async (req, res) => {
    const pfad = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    let datei = join(dir, pfad);
    try { if (!(await stat(datei)).isFile()) throw new Error(); }
    catch { datei = join(dir, 'index.html'); } // wie Cloudflare Pages ohne 404.html: SPA-Fallback
    res.writeHead(200, { 'Content-Type': TYPEN[extname(datei)] || 'application/octet-stream' });
    res.end(await readFile(datei));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, baseUrl: `http://127.0.0.1:${server.address().port}` })));
}

describe('Nur-Lese-Ansicht', () => {
  const z = {};
  before(async () => {
    z.stack = await startStack();
    const bild = (await api(z.stack, 'POST', '/api/uploads', { roh: erzeugePng(40, 20), typ: 'image/png' })).daten.url;
    await beitragAnlegen(z.stack, { authorName: 'Alex', title: 'Hallo Freund:innen', body: `Grüße von oben!\n\n![Balkon](${bild})`, tags: ['balkon'] });
    await beitragAnlegen(z.stack, { authorName: 'Bo', title: 'Linsen für alle', body: 'Rezept folgt.', tags: ['kochen'] });
    const s = await api(z.stack, 'POST', '/api/suggestions', { json: { authorName: 'Cem', title: 'Matcha-Bar im Flur', body: 'Wäre ein Lifestyle.' } });
    await api(z.stack, 'POST', `/api/suggestions/${s.daten.id}/comments`, { json: { authorName: 'Dana', body: 'Unbedingt!' } });
    z.vorschlagId = s.daten.id;

    z.snap = mkdtempSync(join(tmpdir(), 'wg-snap-'));
    exportSnapshot({ dataDir: z.stack.dataDir, outDir: z.snap });
    await run(process.execPath, [join(ROOT, 'scripts', 'build.mjs'), '--readonly', '--snapshot', z.snap], { cwd: ROOT });
    await z.stack.stop(); // ab hier gibt es kein Backend mehr
    z.statisch = await statischerServer(join(ROOT, 'web', 'dist-readonly'));
    z.browser = await startBrowser();
  });
  after(async () => {
    await z.browser?.close();
    z.statisch?.server.close();
    rmSync(z.snap, { recursive: true, force: true });
  });

  const seite = async (viewport = DESKTOP) => {
    const page = await neueSeite(z.browser, z.statisch, { viewport });
    page.apiAnfragen = [];
    page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) page.apiAnfragen.push(r.url()); });
    return page;
  };

  test('Startseite: Stempel, „Komm vorbei“, kein Schreib-Button, Stand im Footer', async () => {
    const page = await seite();
    await page.goto('/');
    await expect(page.getByRole('img', { name: 'Stempel: Nur Lesezugriff' }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mitschreiben? Komm vorbei!' })).toBeVisible();
    await expect(page.getByText('WLAN-Passwort gibt es gegen einen Hafer-Matcha', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Beitrag schreiben' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Moderation', exact: true })).toHaveCount(0);
    await expect(page.getByText(/Nur-Lese-Ansicht für Freund:innen\. Stand: /)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Wir sind ja sooo alternativ' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Hallo Freund:innen' })).toBeVisible();
    assert.deepEqual(page.apiAnfragen, []);
    assert.deepEqual(page.probleme, []);
    await page.context().close();
  });

  test('Blog: Liste, Suche, Tag, Beitrag mit Bild, ohne Bearbeiten; Direktaufruf funktioniert', async () => {
    const page = await seite();
    await page.goto('/blog?q=linsen');
    await expect(page.getByText('1 Beitrag zu „linsen“')).toBeVisible();
    await page.goto('/blog/hallo-freund-innen');
    await expect(page.getByRole('heading', { name: 'Hallo Freund:innen', level: 1 })).toBeVisible();
    await expect.poll(() => page.getByRole('img', { name: 'Balkon' }).evaluate((img) => img.complete && img.naturalWidth === 40), 'Bild geladen');
    await expect(page.getByRole('link', { name: 'Bearbeiten' })).toHaveCount(0);
    await page.getByRole('link', { name: '#balkon' }).click();
    await expect(page.getByText('1 Beitrag mit #balkon')).toBeVisible();
    await page.goto('/blog/gibts-nicht');
    await expect(page.getByRole('heading', { name: 'Hier ist nichts' })).toBeVisible();
    assert.deepEqual(page.apiAnfragen, []);
    await page.context().close();
  });

  test('Vorschläge: Stimmen nur als Zahl, Diskussion lesbar, Mitdiskutieren nur vor Ort', async () => {
    const page = await seite();
    await page.goto('/vorschlaege');
    await expect(page.getByRole('link', { name: 'Matcha-Bar im Flur', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Vorschlag machen' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /stimmen/i })).toHaveCount(0);
    await expect(page.getByLabel('1 Stimme')).toHaveCount(0); // ohne X-Voter-Id beim Anlegen: 0 Stimmen
    await expect(page.getByLabel('0 Stimmen')).toBeVisible();
    await page.getByRole('link', { name: 'Matcha-Bar im Flur', exact: true }).click();
    await expect(page.getByText('Unbedingt!')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mitdiskutieren? Komm vorbei!' })).toBeVisible();
    await expect(page.getByLabel('Kommentar')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bearbeiten' })).toHaveCount(0);
    assert.deepEqual(page.apiAnfragen, []);
    await page.context().close();
  });

  test('Schreibseiten zeigen „Nur bei uns im WLAN“', async () => {
    const page = await seite();
    for (const pfad of ['/editor', '/editor/hallo-freund-innen', '/vorschlaege/neu']) {
      await page.goto(pfad);
      await expect(page.getByRole('heading', { name: 'Nur bei uns im WLAN', level: 1 })).toBeVisible();
    }
    assert.deepEqual(page.apiAnfragen, []);
    await page.context().close();
  });

  test('Screenshots', async () => {
    mkdirSync(SCREENSHOTS, { recursive: true });
    for (const [name, viewport] of [['desktop', DESKTOP], ['handy', HANDY]]) {
      const page = await seite(viewport);
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Mitschreiben? Komm vorbei!' })).toBeVisible();
      await page.screenshot({ path: join(SCREENSHOTS, `nurlesen-start-${name}.png`) });
      await page.goto(`/vorschlaege/${z.vorschlagId}`);
      await expect(page.getByText('Unbedingt!')).toBeVisible();
      await page.screenshot({ path: join(SCREENSHOTS, `nurlesen-vorschlag-${name}.png`), fullPage: true });
      await page.context().close();
    }
  });
});
