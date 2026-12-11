import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { startInstance, ADMIN_PASSWORD, PNG } from './testutil.js';

const post = (o = {}) => ({ authorName: 'Anna', title: 'Hallo Welt', body: 'Erster Text', tags: [], ...o });
const token = (t) => ({ 'x-edit-token': t });

describe('Health, Apps, Header', () => {
  let t;
  before(async () => (t = await startInstance()));
  after(() => t.close());

  test('health', async () => {
    const r = await t.req('GET', '/api/health');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { ok: true });
  });

  test('Security-Header', async () => {
    const r = await t.req('GET', '/api/health');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(r.headers.get('referrer-policy'));
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /img-src 'self' data:/);
    assert.match(csp, /style-src 'self' 'unsafe-inline'/);
  });

  test('Apps-Liste aus apps.json', async () => {
    const r = await t.req('GET', '/api/apps');
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.json));
    assert.equal(r.json[0].name, 'Blog');
    assert.equal(r.json[0].url, '/blog');
  });

  test('unbekannte API-Route: JSON-404, falsche Methode: 405', async () => {
    const a = await t.req('GET', '/api/gibtsnicht');
    assert.equal(a.status, 404);
    assert.ok(a.json.error);
    const b = await t.req('DELETE', '/api/health');
    assert.equal(b.status, 405);
  });
});

describe('Moderation per Passwort', () => {
  let t;
  before(async () => (t = await startInstance({ app: { loginMaxAttempts: 3 } })));
  after(() => t.close());

  test('Login ok setzt Cookie mit Flags, me liefert admin und moderation', async () => {
    const r = await t.login();
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { admin: true });
    const sc = r.headers.get('set-cookie');
    assert.match(sc, /^wg_session=/);
    assert.match(sc, /HttpOnly/);
    assert.match(sc, /SameSite=Lax/);
    assert.match(sc, /Path=\//);
    assert.match(sc, /Max-Age=1209600/);
    const me = await t.req('GET', '/api/auth/me', { cookie: r.cookie });
    assert.deepEqual(me.json, { admin: true, moderation: true });
  });

  test('me ohne Login: admin false, moderation true', async () => {
    const me = await t.req('GET', '/api/auth/me');
    assert.equal(me.status, 200);
    assert.deepEqual(me.json, { admin: false, moderation: true });
  });

  test('manipuliertes oder fremd signiertes Cookie wird abgelehnt', async () => {
    const r = await t.login();
    const me = await t.req('GET', '/api/auth/me', { cookie: r.cookie.slice(0, -2) + 'xx' });
    assert.equal(me.json.admin, false);
    const faelschung = `wg_session=admin.${Math.floor(Date.now() / 1000) + 1000}.AAAA`;
    assert.equal((await t.req('GET', '/api/auth/me', { cookie: faelschung })).json.admin, false);
  });

  test('Logout löscht das Cookie', async () => {
    const r = await t.login();
    const out = await t.req('POST', '/api/auth/logout', { cookie: r.cookie });
    assert.equal(out.status, 204);
    assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  });

  test('Login ohne Passwort: 400, falscher Content-Type: 415', async () => {
    assert.equal((await t.req('POST', '/api/auth/login', { body: {} })).status, 400);
    const b = await t.req('POST', '/api/auth/login', { raw: 'password=x', headers: { 'content-type': 'text/plain' } });
    assert.equal(b.status, 415);
  });

  test('falsches Passwort 401, danach Rate-Limit 429 (auch mit richtigem Passwort)', async () => {
    for (let i = 0; i < 3; i++) {
      const r = await t.login('falsch-falsch-falsch');
      assert.equal(r.status, 401);
      assert.equal(r.json.error, 'Das Passwort ist falsch.');
    }
    const r = await t.login();
    assert.equal(r.status, 429);
    assert.ok(Number(r.headers.get('retry-after')) >= 1);
  });
});

describe('Moderation aus (ohne WG_ADMIN_PASSWORD)', () => {
  let t;
  before(async () => (t = await startInstance({ app: { adminPassword: null } })));
  after(() => t.close());

  test('Login antwortet 404 mit deutscher Meldung, me zeigt moderation false', async () => {
    const r = await t.login('irgendwas');
    assert.equal(r.status, 404);
    assert.match(r.json.error, /Moderation/);
    assert.deepEqual((await t.req('GET', '/api/auth/me')).json, { admin: false, moderation: false });
  });

  test('ein gefälschtes Cookie macht niemanden zum Admin', async () => {
    const p = await t.schreibe();
    const fake = `wg_session=admin.${Math.floor(Date.now() / 1000) + 1000}.${'A'.repeat(43)}`;
    assert.equal((await t.req('DELETE', `/api/posts/${p.id}`, { cookie: fake })).status, 403);
  });
});

describe('Beiträge ohne Konto', () => {
  let t;
  before(async () => (t = await startInstance()));
  after(() => t.close());

  test('Posten ohne Anmeldung: 201, sofort sichtbar, editToken einmalig', async () => {
    const c = await t.req('POST', '/api/posts', { body: post() });
    assert.equal(c.status, 201);
    assert.match(c.json.editToken, /^[A-Za-z0-9_-]{43}$/); // 32 Bytes base64url
    assert.equal(c.json.author, 'Anna');
    assert.equal('published' in c.json, false);
    const get = await t.req('GET', `/api/posts/${c.json.slug}`);
    assert.equal(get.status, 200);
    assert.equal('editToken' in get.json, false);
    assert.equal('edit_token_hash' in get.json, false);
    assert.ok(!get.text.includes(c.json.editToken));
    const list = await t.req('GET', '/api/posts');
    assert.ok(list.json.posts.some((p) => p.slug === c.json.slug));
    assert.ok(!list.text.includes(c.json.editToken));
    assert.ok(!list.text.includes('edit_token'));
  });

  test('in der Datenbank steht nur der SHA-256-Hash des Tokens', async () => {
    const c = await t.schreibe();
    const row = t.server.db.prepare('SELECT edit_token_hash FROM posts WHERE id = ?').get(c.id);
    assert.equal(row.edit_token_hash, createHash('sha256').update(c.editToken).digest('hex'));
    assert.notEqual(row.edit_token_hash, c.editToken);
    const alle = JSON.stringify(t.server.db.prepare('SELECT * FROM posts').all());
    assert.ok(!alle.includes(c.editToken));
  });

  test('jeder Beitrag bekommt einen anderen Token', async () => {
    const a = await t.schreibe();
    const b = await t.schreibe();
    assert.notEqual(a.editToken, b.editToken);
  });

  test('Validierung mit deutschen Meldungen', async () => {
    const cases = [
      [post({ authorName: '' }), /Name/],
      [post({ authorName: '   ' }), /Name/],
      [post({ authorName: undefined }), /Name/],
      [post({ authorName: 'x'.repeat(41) }), /Name/],
      [post({ authorName: 42 }), /Name/],
      [post({ title: '' }), /Titel/],
      [post({ title: 'x'.repeat(121) }), /Titel/],
      [post({ body: '' }), /Text/],
      [post({ body: 'x'.repeat(50001) }), /Text/],
      [post({ tags: Array.from({ length: 9 }, (_, i) => 't' + i) }), /Tags/],
      [post({ coverImage: 'http://evil/x.png' }), /Titelbild/],
    ];
    for (const [body, re] of cases) {
      const r = await t.req('POST', '/api/posts', { body });
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 60));
      assert.match(r.json.error, re);
    }
    assert.equal((await t.req('POST', '/api/posts', { body: post({ authorName: 'x'.repeat(40) }) })).status, 201);
  });

  test('Fokuspunkt des Titelbilds: speichern, ändern, zurücksetzen, nur mit Titelbild', async () => {
    const cover = (await t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } })).json.url;
    const c = await t.req('POST', '/api/posts', { body: post({ coverImage: cover, coverFocus: { x: 40, y: 20 } }) });
    assert.equal(c.status, 201);
    assert.deepEqual(c.json.coverFocus, { x: 40, y: 20 });
    assert.deepEqual((await t.req('GET', `/api/posts/${c.json.slug}`)).json.coverFocus, { x: 40, y: 20 });
    assert.deepEqual((await t.req('GET', '/api/posts')).json.posts.find((p) => p.id === c.json.id).coverFocus, { x: 40, y: 20 });
    const tok = { 'x-edit-token': c.json.editToken };
    const neu = await t.req('PUT', `/api/posts/${c.json.id}`, { body: post({ coverImage: cover, coverFocus: { x: 0, y: 100 } }), headers: tok });
    assert.deepEqual(neu.json.coverFocus, { x: 0, y: 100 });
    const mitte = await t.req('PUT', `/api/posts/${c.json.id}`, { body: post({ coverImage: cover }), headers: tok });
    assert.equal(mitte.json.coverFocus, null);
    const ohneBild = await t.req('POST', '/api/posts', { body: post({ coverFocus: { x: 10, y: 10 } }) });
    assert.equal(ohneBild.status, 201);
    assert.equal(ohneBild.json.coverFocus, null);
    for (const f of [{ x: 101, y: 0 }, { x: -1, y: 5 }, { x: 1.5, y: 5 }, { x: '5', y: 5 }, { x: 5 }, [5, 5], 'mitte']) {
      const r = await t.req('POST', '/api/posts', { body: post({ coverImage: cover, coverFocus: f }) });
      assert.equal(r.status, 400, JSON.stringify(f));
      assert.match(r.json.error, /Bildausschnitt/);
    }
  });

  test('Autorname ist Text: HTML bleibt unverändert, Steuerzeichen und Leerraum werden bereinigt', async () => {
    const xss = `<img src=x onerror=alert(1)> "Anna" & Co`;
    const c = await t.req('POST', '/api/posts', { body: post({ authorName: xss }) });
    assert.equal(c.status, 201);
    assert.equal(c.json.author, xss);
    const d = await t.req('POST', '/api/posts', { body: post({ authorName: '  Be\n\tn\u0000  Müller ' }) });
    assert.equal(d.json.author, 'Be n Müller');
  });

  test('JSON-Body über 1 MB: 413; kaputtes JSON: 400', async () => {
    const big = await t.req('POST', '/api/posts', { raw: JSON.stringify({ body: 'x'.repeat(1100000) }), headers: { 'content-type': 'application/json' } });
    assert.equal(big.status, 413);
    const bad = await t.req('POST', '/api/posts', { raw: '{nope', headers: { 'content-type': 'application/json' } });
    assert.equal(bad.status, 400);
  });

  test('CRUD mit Token, Slug mit Umlauten, Excerpt, Tags klein, Kollision', async () => {
    const c = await t.req('POST', '/api/posts', {
      body: post({ title: 'Müll & Größe: Äpfel öffnen!', body: '# Titel\n\nEin **fetter** Text mit [Link](http://x.de) und ![Bild](/uploads/a.png)', tags: ['Putzplan', ' WG ', 'putzplan'] }),
    });
    assert.equal(c.status, 201);
    assert.equal(c.json.slug, 'muell-groesse-aepfel-oeffnen');
    assert.deepEqual(c.json.tags, ['putzplan', 'wg']);
    assert.equal(c.json.excerpt, 'Titel Ein fetter Text mit Link und');
    assert.ok(c.json.body.startsWith('# Titel'));

    const dup = await t.req('POST', '/api/posts', { body: post({ title: 'Müll & Größe: Äpfel öffnen!' }) });
    assert.equal(dup.json.slug, 'muell-groesse-aepfel-oeffnen-2');
    const dup3 = await t.req('POST', '/api/posts', { body: post({ title: 'Müll & Größe: Äpfel öffnen!' }) });
    assert.equal(dup3.json.slug, 'muell-groesse-aepfel-oeffnen-3');

    const up = await t.req('PUT', `/api/posts/${c.json.id}`, { headers: token(c.json.editToken), body: post({ title: 'Müll & Größe: Äpfel öffnen!', body: 'Neu', tags: ['neu'] }) });
    assert.equal(up.status, 200);
    assert.equal(up.json.body, 'Neu');
    assert.deepEqual(up.json.tags, ['neu']);
    assert.equal(up.json.slug, c.json.slug);
    assert.equal('editToken' in up.json, false);

    const del = await t.req('DELETE', `/api/posts/${c.json.id}`, { headers: token(c.json.editToken) });
    assert.equal(del.status, 204);
    assert.equal((await t.req('GET', `/api/posts/${c.json.slug}`)).status, 404);
    assert.equal((await t.req('DELETE', `/api/posts/${c.json.id}`, { headers: token(c.json.editToken) })).status, 404);
  });

  test('lange Texte: Excerpt höchstens ca. 200 Zeichen', async () => {
    const r = await t.req('POST', '/api/posts', { body: post({ title: 'Lang', body: 'wort '.repeat(200) }) });
    assert.ok(r.json.excerpt.length <= 201);
    assert.ok(r.json.excerpt.endsWith('…'));
  });

  test('PUT/DELETE ohne Token, mit falschem oder fremdem Token: 403, unbekannte ID: 404', async () => {
    const mein = await t.schreibe({ title: 'Annas Beitrag' });
    const fremd = await t.schreibe({ title: 'Bens Beitrag', authorName: 'Ben' });
    for (const headers of [{}, token('falsch'), token(''), token(mein.editToken.slice(0, -1) + 'x'), token(fremd.editToken)]) {
      assert.equal((await t.req('PUT', `/api/posts/${mein.id}`, { headers, body: post({ title: 'Gekapert' }) })).status, 403);
      assert.equal((await t.req('DELETE', `/api/posts/${mein.id}`, { headers })).status, 403);
    }
    assert.equal((await t.req('PUT', '/api/posts/99999', { headers: token(mein.editToken), body: post() })).status, 404);
    assert.equal((await t.req('PUT', '/api/posts/abc', { headers: token(mein.editToken), body: post() })).status, 404);
    const get = await t.req('GET', `/api/posts/${mein.slug}`);
    assert.equal(get.json.title, 'Annas Beitrag');
    // das Cookie eines Nicht-Admins hilft auch nicht
    assert.equal((await t.req('DELETE', `/api/posts/${mein.id}`, { cookie: 'wg_session=quatsch' })).status, 403);
  });

  test('Admin darf fremde Beiträge ändern und löschen, ohne Token', async () => {
    const c = await t.schreibe({ title: 'Zu moderieren' });
    const admin = (await t.login()).cookie;
    const up = await t.req('PUT', `/api/posts/${c.id}`, { cookie: admin, body: post({ title: 'Zu moderieren', body: 'Bereinigt' }) });
    assert.equal(up.status, 200);
    assert.equal(up.json.body, 'Bereinigt');
    assert.equal((await t.req('DELETE', `/api/posts/${c.id}`, { cookie: admin })).status, 204);
    assert.equal((await t.req('GET', `/api/posts/${c.slug}`)).status, 404);
  });

  test('Admin darf auch Altbeiträge ohne Token ändern, Token-Besitz ohne Hash nützt nichts', async () => {
    const c = await t.schreibe({ title: 'Altbeitrag' });
    t.server.db.prepare('UPDATE posts SET edit_token_hash = NULL WHERE id = ?').run(c.id);
    assert.equal((await t.req('PUT', `/api/posts/${c.id}`, { headers: token(c.editToken), body: post() })).status, 403);
    assert.equal((await t.req('PUT', `/api/posts/${c.id}`, { headers: token(''), body: post() })).status, 403);
    const admin = (await t.login()).cookie;
    assert.equal((await t.req('DELETE', `/api/posts/${c.id}`, { cookie: admin })).status, 204);
  });

  test('Entwürfe und /api/my/posts gibt es nicht mehr', async () => {
    const c = await t.req('POST', '/api/posts', { body: { ...post({ title: 'Kein Entwurf' }), published: false } });
    assert.equal(c.status, 201);
    assert.equal((await t.req('GET', `/api/posts/${c.json.slug}`)).status, 200);
    assert.equal((await t.req('GET', '/api/my/posts')).status, 404);
  });
});

describe('Alt-Slug-Weiterleitung', () => {
  let t;
  before(async () => (t = await startInstance()));
  after(() => t.close());

  test('Umbenennen: alter Slug liefert { redirectTo } mit 200, neuer den Beitrag', async () => {
    const c = await t.schreibe({ title: 'Alter Titel' });
    const up = await t.req('PUT', `/api/posts/${c.id}`, { headers: token(c.editToken), body: post({ title: 'Neuer Titel' }) });
    assert.equal(up.json.slug, 'neuer-titel');
    const alt = await t.req('GET', '/api/posts/alter-titel');
    assert.equal(alt.status, 200);
    assert.deepEqual(alt.json, { redirectTo: 'neuer-titel' });
    assert.equal((await t.req('GET', '/api/posts/neuer-titel')).json.id, c.id);
  });

  test('mehrfaches Umbenennen: alle alten Slugs zeigen auf den aktuellen, Zurückbenennen räumt auf', async () => {
    const c = await t.schreibe({ title: 'Eins' });
    for (const titel of ['Zwei', 'Drei']) await t.req('PUT', `/api/posts/${c.id}`, { headers: token(c.editToken), body: post({ title: titel }) });
    assert.deepEqual((await t.req('GET', '/api/posts/eins')).json, { redirectTo: 'drei' });
    assert.deepEqual((await t.req('GET', '/api/posts/zwei')).json, { redirectTo: 'drei' });
    await t.req('PUT', `/api/posts/${c.id}`, { headers: token(c.editToken), body: post({ title: 'Eins' }) });
    assert.equal((await t.req('GET', '/api/posts/eins')).json.id, c.id);
    assert.deepEqual((await t.req('GET', '/api/posts/drei')).json, { redirectTo: 'eins' });
  });

  test('ein alter Slug gehört weiter dem alten Beitrag, auch wenn ein neuer Beitrag den Titel nimmt', async () => {
    const c = await t.schreibe({ title: 'Reserviert' });
    await t.req('PUT', `/api/posts/${c.id}`, { headers: token(c.editToken), body: post({ title: 'Umgezogen' }) });
    const neu = await t.schreibe({ title: 'Reserviert' });
    assert.equal(neu.slug, 'reserviert-2');
    assert.deepEqual((await t.req('GET', '/api/posts/reserviert')).json, { redirectTo: 'umgezogen' });
  });

  test('Gelöscht: alter Slug ist 404; Titel gleich: kein Redirect-Eintrag', async () => {
    const c = await t.schreibe({ title: 'Wird gelöscht' });
    await t.req('PUT', `/api/posts/${c.id}`, { headers: token(c.editToken), body: post({ title: 'Wird gelöscht 2' }) });
    await t.req('DELETE', `/api/posts/${c.id}`, { headers: token(c.editToken) });
    assert.equal((await t.req('GET', '/api/posts/wird-geloescht')).status, 404);
    const d = await t.schreibe({ title: 'Bleibt' });
    await t.req('PUT', `/api/posts/${d.id}`, { headers: token(d.editToken), body: post({ title: 'Bleibt', body: 'anderer Text' }) });
    assert.equal(t.server.db.prepare('SELECT COUNT(*) AS n FROM slug_redirects WHERE post_id = ?').get(d.id).n, 0);
  });
});

describe('Rate-Limits', () => {
  test('Beiträge: das elfte pro Stunde und IP wird abgewiesen (Standard 10)', async () => {
    const t = await startInstance({ app: { postsMaxPerHour: undefined } });
    try {
      for (let i = 0; i < 10; i++) assert.equal((await t.req('POST', '/api/posts', { body: post({ title: `Nr ${i}` }) })).status, 201);
      const r = await t.req('POST', '/api/posts', { body: post({ title: 'Zu viel' }) });
      assert.equal(r.status, 429);
      assert.match(r.json.error, /Beiträge/);
      assert.ok(Number(r.headers.get('retry-after')) >= 1);
    } finally {
      await t.close();
    }
  });

  test('Limits sind per Option einstellbar; Uploads haben ein eigenes Limit; Lesen ist frei', async () => {
    const t = await startInstance({ app: { postsMaxPerHour: 2, uploadsMaxPerHour: 1 } });
    try {
      assert.equal((await t.req('POST', '/api/posts', { body: post() })).status, 201);
      assert.equal((await t.req('POST', '/api/posts', { body: post() })).status, 201);
      assert.equal((await t.req('POST', '/api/posts', { body: post() })).status, 429);
      const up = () => t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } });
      assert.equal((await up()).status, 201);
      const zwei = await up();
      assert.equal(zwei.status, 429);
      assert.match(zwei.json.error, /Bilder/);
      assert.equal((await t.req('GET', '/api/posts')).status, 200);
    } finally {
      await t.close();
    }
  });

  test('Das Fenster läuft ab: danach geht es wieder', async () => {
    const t = await startInstance({ app: { postsMaxPerHour: 1, rateWindowMs: 300 } });
    try {
      assert.equal((await t.req('POST', '/api/posts', { body: post() })).status, 201);
      assert.equal((await t.req('POST', '/api/posts', { body: post() })).status, 429);
      await new Promise((r) => setTimeout(r, 400));
      assert.equal((await t.req('POST', '/api/posts', { body: post() })).status, 201);
    } finally {
      await t.close();
    }
  });

  test('Standard für Uploads: 30 pro Stunde', async () => {
    const t = await startInstance({ app: { uploadsMaxPerHour: undefined } });
    try {
      for (let i = 0; i < 30; i++) assert.equal((await t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } })).status, 201, `Upload ${i}`);
      assert.equal((await t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } })).status, 429);
    } finally {
      await t.close();
    }
  });
});

describe('Suche, Tags, Paginierung', () => {
  let t;
  before(async () => {
    t = await startInstance();
    for (let i = 1; i <= 25; i++) {
      const r = await t.req('POST', '/api/posts', {
        body: post({ title: `Beitrag ${i}`, body: i % 5 === 0 ? 'Es geht um Katzen und 100% Spaß_' : 'Allgemeiner Text', tags: i % 2 ? ['ungerade'] : ['gerade', 'WG'] }),
      });
      assert.equal(r.status, 201);
    }
  });
  after(() => t.close());

  test('Paginierung: 10 pro Seite, neueste zuerst', async () => {
    const p1 = await t.req('GET', '/api/posts');
    assert.equal(p1.json.total, 25);
    assert.equal(p1.json.page, 1);
    assert.equal(p1.json.pageSize, 10);
    assert.equal(p1.json.posts.length, 10);
    assert.equal(p1.json.posts[0].title, 'Beitrag 25');
    const p3 = await t.req('GET', '/api/posts?page=3');
    assert.equal(p3.json.posts.length, 5);
    assert.equal(p3.json.posts[4].title, 'Beitrag 1');
    const p9 = await t.req('GET', '/api/posts?page=9');
    assert.equal(p9.json.posts.length, 0);
    assert.equal((await t.req('GET', '/api/posts?page=abc')).json.page, 1);
  });

  test('Suche q in Titel und Text, Sonderzeichen sind wörtlich', async () => {
    assert.equal((await t.req('GET', '/api/posts?q=katzen')).json.total, 5);
    assert.equal((await t.req('GET', '/api/posts?q=Beitrag 12')).json.total, 1);
    assert.equal((await t.req('GET', '/api/posts?q=' + encodeURIComponent('100%'))).json.total, 5);
    assert.equal((await t.req('GET', '/api/posts?q=' + encodeURIComponent('%'))).json.total, 5);
    assert.equal((await t.req('GET', '/api/posts?q=' + encodeURIComponent('_'))).json.total, 5);
  });

  test('Tag-Filter (Groß-/Kleinschreibung egal) und Kombination mit q', async () => {
    assert.equal((await t.req('GET', '/api/posts?tag=gerade')).json.total, 12);
    assert.equal((await t.req('GET', '/api/posts?tag=WG')).json.total, 12);
    assert.equal((await t.req('GET', '/api/posts?tag=ungerade')).json.total, 13);
    assert.equal((await t.req('GET', '/api/posts?tag=nix')).json.total, 0);
    assert.equal((await t.req('GET', '/api/posts?tag=gerade&q=katzen')).json.total, 2);
  });
});

describe('Uploads', () => {
  let t;
  before(async () => (t = await startInstance()));
  after(() => t.close());
  const png = (extra = {}) => t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' }, ...extra });

  test('ohne Anmeldung erlaubt (auch ohne Beitrag)', async () => {
    assert.equal((await png()).status, 201);
  });

  test('gültiges PNG: url, Auslieferung mit Content-Type', async () => {
    const r = await png();
    assert.equal(r.status, 201);
    assert.match(r.json.url, /^\/uploads\/[a-f0-9]{32}\.png$/);
    const get = await fetch(t.base + r.json.url);
    assert.equal(get.status, 200);
    assert.equal(get.headers.get('content-type'), 'image/png');
    assert.match(get.headers.get('cache-control'), /max-age/);
    assert.deepEqual(Buffer.from(await get.arrayBuffer()), PNG);
    const r2 = await png();
    assert.notEqual(r.json.url, r2.json.url);
  });

  test('gefälschter Typ: HTML als PNG deklariert 400, PNG als JPEG deklariert 400', async () => {
    const a = await t.req('POST', '/api/uploads', { raw: '<script>alert(1)</script>', headers: { 'content-type': 'image/png' } });
    assert.equal(a.status, 400);
    const b = await t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/jpeg' } });
    assert.equal(b.status, 400);
  });

  test('nicht erlaubter Content-Type: 415, leer: 400', async () => {
    const a = await t.req('POST', '/api/uploads', { raw: 'x', headers: { 'content-type': 'image/svg+xml' } });
    assert.equal(a.status, 415);
    const b = await t.req('POST', '/api/uploads', { raw: '', headers: { 'content-type': 'image/png' } });
    assert.equal(b.status, 400);
  });

  test('über 5 MB: 413', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    const r = await t.req('POST', '/api/uploads', { raw: big, headers: { 'content-type': 'image/png' } });
    assert.equal(r.status, 413);
  });

  test('unbekannte oder ungültige Upload-Pfade: 404', async () => {
    assert.equal((await t.req('GET', '/uploads/' + 'a'.repeat(32) + '.png')).status, 404);
    assert.equal((await t.rawGet('/uploads/..%2Fsecret')).status, 404);
  });
});

describe('Obergrenze für den Upload-Ordner', () => {
  test('ist die Gesamtgröße erreicht, antwortet der Server mit 507', async () => {
    const t = await startInstance({ app: { uploadDirMaxBytes: PNG.length * 2 + 10 } });
    try {
      const up = () => t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } });
      assert.equal((await up()).status, 201);
      assert.equal((await up()).status, 201);
      const r = await up();
      assert.equal(r.status, 507);
      assert.match(r.json.error, /Speicher/);
      // Beiträge ohne Bild gehen weiter
      assert.equal((await t.req('POST', '/api/posts', { body: post() })).status, 201);
    } finally {
      await t.close();
    }
  });

  test('knappe Obergrenze: das zweite Bild passt nicht mehr', async () => {
    const t = await startInstance({ app: { uploadDirMaxBytes: PNG.length + 10 } });
    try {
      const up = () => t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } });
      assert.equal((await up()).status, 201);
      assert.equal((await up()).status, 507);
    } finally {
      await t.close();
    }
  });
});

describe('Kommentare unter Beiträgen', () => {
  let t;
  before(async () => (t = await startInstance()));
  after(() => t.close());
  const kommentiere = (id, o = {}) => t.req('POST', `/api/posts/${id}/comments`, { body: { authorName: 'Cem', body: 'Schöner Beitrag!', ...o } });

  test('ohne Konto kommentieren: 201 mit Token, erscheint am Beitrag und zählt in der Liste', async () => {
    const p = await t.schreibe({ title: 'Mit Kommentaren' });
    const c = await kommentiere(p.id);
    assert.equal(c.status, 201);
    assert.equal(c.json.author, 'Cem');
    assert.equal(c.json.body, 'Schöner Beitrag!');
    assert.match(c.json.editToken, /^[A-Za-z0-9_-]{43}$/);
    await kommentiere(p.id, { authorName: 'Dana', body: '**Ja!**' });
    const d = (await t.req('GET', `/api/posts/${p.slug}`)).json;
    assert.deepEqual(d.comments.map((k) => k.author), ['Cem', 'Dana']);
    assert.equal(d.commentCount, 2);
    assert.ok(d.comments.every((k) => !('editToken' in k) && !('edit_token_hash' in k)));
    const liste = (await t.req('GET', '/api/posts')).json.posts.find((x) => x.id === p.id);
    assert.equal(liste.commentCount, 2);
    assert.equal(liste.comments, undefined);
  });

  test('Validierung: Name und Text, unbekannter Beitrag 404', async () => {
    const p = await t.schreibe({ title: 'Validierung' });
    for (const [o, re] of [[{ authorName: '' }, /Name/], [{ body: '   ' }, /Kommentar/], [{ body: 'x'.repeat(5001) }, /Kommentar/]]) {
      const r = await kommentiere(p.id, o);
      assert.equal(r.status, 400);
      assert.match(r.json.error, re);
    }
    assert.equal((await kommentiere(999999)).status, 404);
    assert.equal((await kommentiere('abc')).status, 404);
  });

  test('löschen nur mit eigenem Token oder als Moderation; mit dem Beitrag verschwinden die Kommentare', async () => {
    const p = await t.schreibe({ title: 'Löschen' });
    const a = (await kommentiere(p.id)).json;
    const b = (await kommentiere(p.id, { authorName: 'Ben' })).json;
    const loesche = (id, o) => t.req('DELETE', `/api/posts/${p.id}/comments/${id}`, o);
    assert.equal((await loesche(a.id, {})).status, 403);
    assert.equal((await loesche(a.id, { headers: { 'x-edit-token': b.editToken } })).status, 403);
    assert.equal((await loesche(a.id, { headers: { 'x-edit-token': p.editToken } })).status, 403); // Beitragstoken reicht nicht
    assert.equal((await loesche(a.id, { headers: { 'x-edit-token': a.editToken } })).status, 204);
    assert.equal((await loesche(a.id, { headers: { 'x-edit-token': a.editToken } })).status, 404);
    const { cookie } = await t.login();
    assert.equal((await loesche(b.id, { cookie })).status, 204);
    const c = (await kommentiere(p.id)).json;
    assert.equal((await t.req('DELETE', `/api/posts/${p.id}`, { headers: { 'x-edit-token': p.editToken } })).status, 204);
    assert.equal((await loesche(c.id, { cookie })).status, 404);
  });
});

describe('Fehlermeldungen auf Englisch (X-Sprache: en)', () => {
  let t;
  before(async () => (t = await startInstance()));
  after(() => t.close());

  test('feste und zusammengesetzte Meldungen, ohne Header weiter Deutsch', async () => {
    const en = { 'x-sprache': 'en' };
    assert.equal((await t.req('GET', '/api/posts/gibt-es-nicht', { headers: en })).json.error, 'Post not found.');
    assert.equal((await t.req('GET', '/api/posts/gibt-es-nicht')).json.error, 'Beitrag nicht gefunden.');
    const r = await t.req('POST', '/api/posts', { body: { authorName: 'A', title: '', body: 'x' }, headers: en });
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'The title must be 1 to 120 characters long.');
    const tags = await t.req('POST', '/api/posts', { body: { authorName: 'A', title: 'T', body: 'x', tags: Array.from({ length: 9 }, (_, i) => `t${i}`) }, headers: en });
    assert.equal(tags.json.error, 'At most 8 tags are allowed.');
  });
});
