import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { slugify, makeExcerpt, newEditToken, hashToken, tokenPasst } from './posts.js';
import { sniffImage } from './uploads.js';
import { openDb, MIGRATIONS } from './db.js';
import { createLimiter } from './limiter.js';
import { createSessionToken, verifySessionToken, gleicherText, SESSION_SECONDS } from './auth.js';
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

test('Moderations-Sitzungstoken: Signatur, Schlüssel und Ablauf', () => {
  const now = Date.now();
  const tok = createSessionToken('s', now);
  assert.equal(verifySessionToken('s', tok, now), true);
  assert.equal(verifySessionToken('anderes', tok, now), false);
  assert.equal(verifySessionToken('s', tok, now + (SESSION_SECONDS + 5) * 1000), false);
  assert.equal(verifySessionToken('s', 'user.9999999999.abc', now), false);
  assert.equal(verifySessionToken('s', '', now), false);
  assert.equal(gleicherText('abc', 'abc'), true);
  assert.equal(gleicherText('abc', 'abd'), false);
  assert.equal(gleicherText('abc', 'abcd'), false);
});

test('Bearbeitungstoken: 32 Bytes base64url, Hash-Vergleich', () => {
  const t = newEditToken();
  assert.equal(Buffer.from(t, 'base64url').length, 32);
  assert.match(t, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(newEditToken(), t);
  const h = hashToken(t);
  assert.match(h, /^[a-f0-9]{64}$/);
  assert.equal(tokenPasst(t, h), true);
  assert.equal(tokenPasst(t + 'x', h), false);
  assert.equal(tokenPasst('', h), false);
  assert.equal(tokenPasst(undefined, h), false);
  assert.equal(tokenPasst(t, null), false);
  assert.equal(tokenPasst(t, 'kein-hex'), false);
});

test('Limiter: zählt, sperrt, räumt nach dem Fenster auf, max 0 schaltet ab', () => {
  const l = createLimiter({ max: 2, windowMs: 1000, message: 'zu viel' });
  l.hit('a', 0);
  l.hit('a', 10);
  assert.throws(() => l.hit('a', 20), (e) => e.status === 429 && e.headers['Retry-After'] === '1');
  l.hit('b', 20);
  l.hit('a', 1001);
  const f = createLimiter({ max: 1, windowMs: 1000, message: 'x' });
  assert.equal(f.blocked('ip', 0), null);
  f.fail('ip', 0);
  assert.equal(f.blocked('ip', 5).status, 429);
  f.reset('ip');
  assert.equal(f.blocked('ip', 5), null);
  const aus = createLimiter({ max: 0, windowMs: 1000, message: 'x' });
  for (let i = 0; i < 5; i++) aus.hit('a', 0);
});

// Das alte Schema (user_version 1, Konten) mit Daten.
function altesSchema(dir) {
  const db = new DatabaseSync(join(dir, 'wg.db'));
  db.exec(MIGRATIONS[0]);
  db.exec('PRAGMA user_version = 1');
  db.exec(`
    INSERT INTO users (id, name, password_hash, created_at) VALUES (1, 'alex', 'scrypt$x$y', '2025-01-01T00:00:00.000Z'), (2, 'robin', 'scrypt$x$y', '2025-01-01T00:00:00.000Z');
    INSERT INTO posts (id, slug, title, body, excerpt, cover_image, published, author_id, created_at, updated_at) VALUES
      (1, 'erster', 'Erster', 'Text eins', 'Text eins', NULL, 1, 1, '2025-02-01T10:00:00.000Z', '2025-02-01T10:00:00.000Z'),
      (2, 'zweiter', 'Zweiter', 'Text zwei', 'Text zwei', '/uploads/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png', 1, 2, '2025-02-02T10:00:00.000Z', '2025-02-03T10:00:00.000Z'),
      (3, 'entwurf', 'Entwurf', 'Noch nicht', 'Noch nicht', NULL, 0, 1, '2025-02-04T10:00:00.000Z', '2025-02-04T10:00:00.000Z');
    INSERT INTO tags (id, name) VALUES (1, 'haushalt'), (2, 'kochen');
    INSERT INTO post_tags (post_id, tag_id) VALUES (1, 1), (1, 2), (2, 2);
  `);
  db.close();
}

test('Migration von der Datenbank im alten Schema: Namen bleiben, Tags bleiben, users weg', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-alt-'));
  try {
    altesSchema(dir);
    const db = openDb(dir);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRATIONS.length);
    const tabellen = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    assert.ok(!tabellen.includes('users'));
    assert.ok(tabellen.includes('slug_redirects'));
    for (const t of ['suggestions', 'suggestion_votes', 'suggestion_comments']) assert.ok(tabellen.includes(t), t);
    const spalten = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
    assert.ok(spalten.includes('author_name') && spalten.includes('edit_token_hash'));
    assert.ok(!spalten.includes('author_id'));
    const posts = db.prepare('SELECT id, slug, author_name, edit_token_hash, published, cover_image, created_at, updated_at FROM posts ORDER BY id').all();
    assert.deepEqual(posts.map((p) => [p.id, p.slug, p.author_name, p.edit_token_hash]), [[1, 'erster', 'alex', null], [2, 'zweiter', 'robin', null], [3, 'entwurf', 'alex', null]]);
    assert.equal(posts[1].cover_image, '/uploads/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png');
    assert.equal(posts[1].updated_at, '2025-02-03T10:00:00.000Z');
    // Tags überleben den Umbau (kein CASCADE-Verlust)
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM post_tags').get().n, 3);
    assert.deepEqual(db.prepare('SELECT t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = 1 ORDER BY t.name').all().map((r) => r.name), ['haushalt', 'kochen']);
    assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
    assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    // der Index auf created_at ist wieder da, AUTOINCREMENT läuft weiter
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'idx_posts_created'").get());
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Migration: Beitrag ohne bekannten Autor heißt „Unbekannt“; über die API: Altbeitrag nur per Moderation änderbar', async () => {
  const { createApp } = await import('./app.js');
  const dir = mkdtempSync(join(tmpdir(), 'wg-alt2-'));
  try {
    altesSchema(dir);
    const roh = new DatabaseSync(join(dir, 'wg.db'));
    roh.exec('PRAGMA foreign_keys = OFF');
    roh.exec("UPDATE posts SET author_id = 99 WHERE id = 1");
    roh.close();
    const server = createApp({ dataDir: dir, adminPassword: 'geheim-geheim' });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const liste = await (await fetch(`${base}/api/posts`)).json();
      assert.equal(liste.total, 2); // der alte Entwurf bleibt unsichtbar
      assert.deepEqual(liste.posts.map((p) => [p.slug, p.author]), [['zweiter', 'robin'], ['erster', 'Unbekannt']]);
      assert.equal((await fetch(`${base}/api/posts/entwurf`)).status, 404);
      const put = (headers) => fetch(`${base}/api/posts/2`, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ authorName: 'robin', title: 'Zweiter', body: 'geändert' }) });
      assert.equal((await put({})).status, 403);
      assert.equal((await put({ 'x-edit-token': 'irgendwas' })).status, 403);
      const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'geheim-geheim' }) });
      const cookie = login.headers.get('set-cookie').split(';')[0];
      assert.equal((await put({ cookie })).status, 200);
    } finally {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Migration setzt user_version und ist idempotent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wg-db-'));
  try {
    openDb(dir).close();
    const db = openDb(dir);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRATIONS.length);
    assert.deepEqual(db.prepare('SELECT cover_focus_x, cover_focus_y FROM posts').all(), []); // Spalten aus Migration 4
    db.close();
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

test('Server-Meldungen auf Englisch: fest, mit Mustern, Unbekanntes bleibt Deutsch', async () => {
  const { meldung, spracheDerAnfrage } = await import('./sprache.js');
  assert.equal(meldung('Beitrag nicht gefunden.', 'en'), 'Post not found.');
  assert.equal(meldung('Beitrag nicht gefunden.', 'de'), 'Beitrag nicht gefunden.');
  assert.equal(meldung('Der Kommentar muss 1 bis 5000 Zeichen lang sein.', 'en'), 'The comment must be 1 to 5000 characters long.');
  assert.equal(meldung('Der Status muss einer von offen, geplant sein.', 'en'), 'The status must be one of offen, geplant.');
  assert.equal(meldung('Etwas ganz Neues.', 'en'), 'Etwas ganz Neues.');
  assert.equal(meldung('Das Feld muss 1 bis 2 Zeichen lang sein.', 'en'), 'Das Feld muss 1 bis 2 Zeichen lang sein.');
  assert.equal(spracheDerAnfrage({ headers: { 'x-sprache': 'en' } }), 'en');
  assert.equal(spracheDerAnfrage({ headers: { 'x-sprache': 'fr' } }), 'de');
  assert.equal(spracheDerAnfrage({ headers: {} }), 'de');
});
