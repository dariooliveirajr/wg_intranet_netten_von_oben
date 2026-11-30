// Gemeinsame Hilfen für die E2E-Tests: echtes Backend, Browser, Nutzer, Seeding.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { createApp } from '../server/app.js';

const run = promisify(execFile);
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SCREENSHOTS = join(ROOT, 'e2e', 'screenshots');
export const DESKTOP = { width: 1280, height: 900 };
export const HANDY = { width: 390, height: 844 };
export const PASSWORT = 'e2e-passwort-12345';
// Kurze Erwartungszeit: Auto-Waiting soll scheitern, statt 30 s zu hängen.
export const TIMEOUT = 10_000;

/** Baut web/dist, falls es fehlt oder force gesetzt ist (npm run test:e2e baut vorher einmal). */
export async function baueWeb({ force = false } = {}) {
  if (!force && existsSync(join(ROOT, 'web', 'dist', 'app.js'))) return;
  await run(process.execPath, [join(ROOT, 'scripts', 'build.mjs')], { cwd: ROOT });
}

/** Startet Backend mit temporärem DATA_DIR auf freiem Port und legt zwei Nutzer an. */
export async function startStack({ userNames = ['alex', 'robin'] } = {}) {
  await baueWeb();
  const dataDir = mkdtempSync(join(tmpdir(), 'wg-e2e-'));
  mkdirSync(dataDir, { recursive: true });
  const users = [];
  for (const name of userNames) {
    await run(process.execPath, [join(ROOT, 'scripts', 'add-user.mjs'), name], {
      cwd: ROOT,
      env: { ...process.env, DATA_DIR: dataDir, WG_PASSWORD: PASSWORT },
    });
    users.push({ name, password: PASSWORT });
  }
  const server = createApp({ dataDir });
  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', ok); // Port 0: das Betriebssystem vergibt einen freien Port
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const stack = {
    baseUrl, dataDir, users, a: users[0], b: users[1],
    async stop() {
      server.closeAllConnections?.();
      await new Promise((ok) => server.close(ok));
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
  return stack;
}

export function chromePfad() {
  return process.env.CHROME_PATH || process.env.CHROME_BIN || '/usr/bin/google-chrome';
}

export function startBrowser() {
  return chromium.launch({ executablePath: chromePfad(), args: ['--no-sandbox'] });
}

/**
 * Neuer Kontext und neue Seite. Sammelt Konsolenfehler, Seitenfehler, fehlgeschlagene
 * Anfragen und HTTP-Fehlerantworten in `page.probleme`, außerdem Dialoge in `page.dialoge`.
 */
export async function neueSeite(browser, stack, { viewport = DESKTOP } = {}) {
  const context = await browser.newContext({ viewport, locale: 'de-DE', timezoneId: 'Europe/Berlin', baseURL: stack.baseUrl });
  context.setDefaultTimeout(TIMEOUT);
  context.setDefaultNavigationTimeout(TIMEOUT);
  const page = await context.newPage();
  page.probleme = [];
  page.dialoge = [];
  page.on('console', (m) => { if (m.type() === 'error') page.probleme.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => page.probleme.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => page.probleme.push(`requestfailed: ${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) page.probleme.push(`http ${r.status()}: ${r.request().method()} ${r.url()}`); });
  page.on('dialog', async (d) => { page.dialoge.push(`${d.type()}: ${d.message()}`); await d.dismiss(); });
  return page;
}

/** Meldet über das Formular an und wartet, bis die Navigation „Abmelden“ zeigt. */
export async function anmelden(page, user) {
  await page.goto('/login');
  await page.getByLabel('Name').fill(user.name);
  await page.getByLabel('Passwort').fill(user.password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByRole('heading', { name: 'Meine Beiträge', level: 1 }).waitFor();
}

/** Öffnet im schmalen Viewport das Menü, falls es zu ist; im breiten Viewport ein No-op. */
export async function menueOeffnen(page) {
  const knopf = page.getByRole('button', { name: 'Menü' });
  if (await knopf.isVisible()) await knopf.click();
}

// ---------- API-Zugriff mit fetch (Node), z. B. zum Seeden und für Gegenproben ----------

export async function apiAnmelden(stack, user) {
  const res = await fetch(`${stack.baseUrl}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: user.name, password: user.password }),
  });
  if (!res.ok) throw new Error(`Login fehlgeschlagen: ${res.status}`);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

export async function api(stack, methode, pfad, { cookie, json, roh, typ } = {}) {
  const headers = {};
  let body;
  if (cookie) headers.Cookie = cookie;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  else if (roh !== undefined) { headers['Content-Type'] = typ; body = roh; }
  const res = await fetch(`${stack.baseUrl}${pfad}`, { method: methode, headers, body });
  let daten = null;
  try { daten = await res.json(); } catch { /* 204 oder kein JSON */ }
  return { status: res.status, daten };
}

export async function beitragAnlegen(stack, cookie, { title, body = 'Text.', tags = [], published = true, coverImage = null }) {
  const r = await api(stack, 'POST', '/api/posts', { cookie, json: { title, body, tags, published, coverImage } });
  if (r.status !== 201) throw new Error(`Beitrag anlegen: ${r.status} ${JSON.stringify(r.daten)}`);
  return r.daten;
}

// ---------- Testbild ----------

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(typ, daten) {
  const len = Buffer.alloc(4); len.writeUInt32BE(daten.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(typ), daten])));
  return Buffer.concat([len, Buffer.from(typ), daten, crc]);
}
/** Gültiges PNG in einer Farbe (Standard: Türkis), Größe w x h. */
export function erzeugePng(w = 8, h = 8, [r, g, b] = [95, 169, 166]) {
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(w, 0); kopf.writeUInt32BE(h, 4); kopf[8] = 8; kopf[9] = 2;
  const zeile = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  const roh = Buffer.concat(Array.from({ length: h }, () => zeile));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', kopf), chunk('IDAT', deflateSync(roh)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Zeigt den gängigen Rahmen eines Testfiles: Stack und Browser vorher/nachher. */
export function rahmen({ before, after }) {
  const z = { stack: null, browser: null };
  before(async () => { z.stack = await startStack(); z.browser = await startBrowser(); });
  after(async () => { await z.browser?.close(); await z.stack?.stop(); });
  return z;
}
