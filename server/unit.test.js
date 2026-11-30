import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { slugify, makeExcerpt } from './posts.js';
import { sniffImage } from './uploads.js';
import { openDb } from './db.js';
import { hashPassword, verifyPassword, createSessionToken, verifySessionToken, SESSION_SECONDS } from './auth.js';
import { PNG } from './testutil.js';

test('slugify: Umlaute und Sonderzeichen', () => {
  assert.equal(slugify('Über Größe & Maß'), 'ueber-groesse-mass');
  assert.equal(slugify('Ärger? Öl! Ünd ß'), 'aerger-oel-uend-ss');
  assert.equal(slugify('!!!'), 'beitrag');
  assert.equal(slugify('Café'), 'cafe');
});

test('makeExcerpt entfernt Markup', () => {
  assert.equal(makeExcerpt('## Hallo\n> Zitat *kursiv* `code`\n- Punkt'), 'Hallo Zitat kursiv code Punkt');
  assert.equal(makeExcerpt('```js\nx=1\n```\nNach dem Code'), 'Nach dem Code');
});

test('sniffImage', () => {
  assert.equal(sniffImage(PNG), 'image/png');
  assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(sniffImage(Buffer.from('GIF89a....')), 'image/gif');
  assert.equal(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(sniffImage(Buffer.from('<svg/>')), null);
});

test('Passwort-Hash und Sitzungstoken', async () => {
  const h = hashPassword('abc');
  assert.ok(await verifyPassword('abc', h));
  assert.ok(!(await verifyPassword('abd', h)));
  const now = Date.now();
  const tok = createSessionToken('s', 7, now);
  assert.equal(verifySessionToken('s', tok, now), 7);
  assert.equal(verifySessionToken('anderes', tok, now), null);
  assert.equal(verifySessionToken('s', tok, now + (SESSION_SECONDS + 5) * 1000), null);
});

test('Migration setzt user_version und ist idempotent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-db-'));
  try {
    openDb(dir).close();
    const db = openDb(dir);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('add-user: legt an, aktualisiert Passwort, prüft Länge', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-cli-'));
  const run = (name, pw) =>
    spawnSync(process.execPath, ['scripts/add-user.mjs', name], {
      env: { ...process.env, DATA_DIR: dir, WG_PASSWORD: pw },
      encoding: 'utf8',
    });
  try {
    const a = run('carla', 'langes-passwort-1');
    assert.equal(a.status, 0, a.stderr);
    assert.match(a.stdout, /angelegt/);
    const b = run('carla', 'anderes-passwort-2');
    assert.equal(b.status, 0, b.stderr);
    assert.match(b.stdout, /aktualisiert/);
    const c = run('dora', 'kurz');
    assert.notEqual(c.status, 0);
    assert.match(c.stderr, /10 Zeichen/);
    const db = new DatabaseSync(join(dir, 'wg.db'));
    const rows = db.prepare('SELECT name, password_hash FROM users').all();
    db.close();
    assert.equal(rows.length, 1);
    assert.ok(await verifyPassword('anderes-passwort-2', rows[0].password_hash));
    assert.ok(!(await verifyPassword('langes-passwort-1', rows[0].password_hash)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Secret wird angelegt und bleibt stabil', async () => {
  const { createApp } = await import('./app.js');
  const dir = mkdtempSync(join(tmpdir(), 'wg-sec-'));
  try {
    const s1 = createApp({ dataDir: dir });
    s1.db.close();
    const f = join(dir, 'secret');
    assert.ok(existsSync(f));
    const m1 = statSync(f).mtimeMs;
    const s2 = createApp({ dataDir: dir });
    s2.db.close();
    assert.equal(statSync(f).mtimeMs, m1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
