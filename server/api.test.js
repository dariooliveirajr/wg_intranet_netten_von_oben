import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startInstance, PASSWORD, PNG } from './testutil.js';

const post = (o = {}) => ({ title: 'Hallo Welt', body: 'Erster Text', tags: [], published: true, ...o });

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

describe('Auth', () => {
  let t;
  before(async () => (t = await startInstance({ app: { loginMaxAttempts: 3 } })));
  after(() => t.close());

  test('Login ok setzt Cookie mit Flags, me liefert Nutzer', async () => {
    const r = await t.login('anna');
    assert.equal(r.status, 200);
    assert.equal(r.json.user.name, 'anna');
    const sc = r.headers.get('set-cookie');
    assert.match(sc, /^wg_session=/);
    assert.match(sc, /HttpOnly/);
    assert.match(sc, /SameSite=Lax/);
    assert.match(sc, /Path=\//);
    assert.match(sc, /Max-Age=1209600/);
    const me = await t.req('GET', '/api/auth/me', { cookie: r.cookie });
    assert.equal(me.json.user.name, 'anna');
  });

  test('me ohne Login: user null', async () => {
    const me = await t.req('GET', '/api/auth/me');
    assert.equal(me.status, 200);
    assert.deepEqual(me.json, { user: null });
  });

  test('manipuliertes Cookie wird abgelehnt', async () => {
    const r = await t.login('anna');
    const me = await t.req('GET', '/api/auth/me', { cookie: r.cookie.slice(0, -2) + 'xx' });
    assert.equal(me.json.user, null);
  });

  test('Logout löscht Cookie, braucht Login', async () => {
    const no = await t.req('POST', '/api/auth/logout');
    assert.equal(no.status, 401);
    const r = await t.login('ben');
    const out = await t.req('POST', '/api/auth/logout', { cookie: r.cookie });
    assert.equal(out.status, 204);
    assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  });

  test('Login ohne Body-Felder: 400, falscher Content-Type: 415', async () => {
    const a = await t.req('POST', '/api/auth/login', { body: { name: 'anna' } });
    assert.equal(a.status, 400);
    const b = await t.req('POST', '/api/auth/login', { raw: 'name=anna', headers: { 'content-type': 'text/plain' } });
    assert.equal(b.status, 415);
  });

  test('falsches Passwort 401, danach Rate-Limit 429 (auch mit richtigem Passwort)', async () => {
    for (let i = 0; i < 3; i++) {
      const r = await t.login('anna', 'falsch-falsch-falsch');
      assert.equal(r.status, 401);
      assert.equal(r.json.error, 'Name oder Passwort ist falsch.');
    }
    const r = await t.login('anna');
    assert.equal(r.status, 429);
  });
});

describe('Beiträge', () => {
  let t, anna, ben;
  before(async () => {
    t = await startInstance();
    anna = (await t.login('anna')).cookie;
    ben = (await t.login('ben')).cookie;
  });
  after(() => t.close());

  test('ohne Login: 401 bei Schreiben und /my/posts', async () => {
    assert.equal((await t.req('POST', '/api/posts', { body: post() })).status, 401);
    assert.equal((await t.req('PUT', '/api/posts/1', { body: post() })).status, 401);
    assert.equal((await t.req('DELETE', '/api/posts/1')).status, 401);
    assert.equal((await t.req('GET', '/api/my/posts')).status, 401);
  });

  test('Validierung mit deutschen Meldungen', async () => {
    const cases = [
      [post({ title: '' }), /Titel/],
      [post({ title: 'x'.repeat(121) }), /Titel/],
      [post({ body: '' }), /Text/],
      [post({ body: 'x'.repeat(50001) }), /Text/],
      [post({ tags: Array.from({ length: 9 }, (_, i) => 't' + i) }), /Tags/],
      [post({ published: 'ja' }), /veröffentlicht/],
      [post({ coverImage: 'http://evil/x.png' }), /Titelbild/],
    ];
    for (const [body, re] of cases) {
      const r = await t.req('POST', '/api/posts', { cookie: anna, body });
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 60));
      assert.match(r.json.error, re);
    }
  });

  test('JSON-Body über 1 MB: 413; kaputtes JSON: 400', async () => {
    const big = await t.req('POST', '/api/posts', { cookie: anna, raw: JSON.stringify({ body: 'x'.repeat(1100000) }), headers: { 'content-type': 'application/json' } });
    assert.equal(big.status, 413);
    const bad = await t.req('POST', '/api/posts', { cookie: anna, raw: '{nope', headers: { 'content-type': 'application/json' } });
    assert.equal(bad.status, 400);
  });

  test('CRUD, Slug mit Umlauten, Excerpt, Tags klein, Kollision', async () => {
    const c = await t.req('POST', '/api/posts', {
      cookie: anna,
      body: post({ title: 'Müll & Größe: Äpfel öffnen!', body: '# Titel\n\nEin **fetter** Text mit [Link](http://x.de) und ![Bild](/uploads/a.png)', tags: ['Putzplan', ' WG ', 'putzplan'] }),
    });
    assert.equal(c.status, 201);
    assert.equal(c.json.slug, 'muell-groesse-aepfel-oeffnen');
    assert.equal(c.json.author, 'anna');
    assert.deepEqual(c.json.tags, ['putzplan', 'wg']);
    assert.equal(c.json.excerpt, 'Titel Ein fetter Text mit Link und');
    assert.equal(c.json.published, true);
    assert.ok(c.json.body.startsWith('# Titel'));

    const dup = await t.req('POST', '/api/posts', { cookie: ben, body: post({ title: 'Müll & Größe: Äpfel öffnen!' }) });
    assert.equal(dup.json.slug, 'muell-groesse-aepfel-oeffnen-2');
    const dup3 = await t.req('POST', '/api/posts', { cookie: ben, body: post({ title: 'Müll & Größe: Äpfel öffnen!' }) });
    assert.equal(dup3.json.slug, 'muell-groesse-aepfel-oeffnen-3');

    const get = await t.req('GET', `/api/posts/${c.json.slug}`);
    assert.equal(get.status, 200);
    assert.equal(get.json.id, c.json.id);

    const up = await t.req('PUT', `/api/posts/${c.json.id}`, { cookie: anna, body: post({ title: 'Müll & Größe: Äpfel öffnen!', body: 'Neu', tags: ['neu'] }) });
    assert.equal(up.status, 200);
    assert.equal(up.json.body, 'Neu');
    assert.deepEqual(up.json.tags, ['neu']);
    assert.equal(up.json.slug, c.json.slug);

    const del = await t.req('DELETE', `/api/posts/${c.json.id}`, { cookie: anna });
    assert.equal(del.status, 204);
    assert.equal((await t.req('GET', `/api/posts/${c.json.slug}`)).status, 404);
    assert.equal((await t.req('DELETE', `/api/posts/${c.json.id}`, { cookie: anna })).status, 404);
  });

  test('lange Texte: Excerpt höchstens ca. 200 Zeichen', async () => {
    const r = await t.req('POST', '/api/posts', { cookie: anna, body: post({ title: 'Lang', body: 'wort '.repeat(200) }) });
    assert.ok(r.json.excerpt.length <= 201);
    assert.ok(r.json.excerpt.endsWith('…'));
  });

  test('fremder Beitrag: PUT/DELETE 403', async () => {
    const c = await t.req('POST', '/api/posts', { cookie: anna, body: post({ title: 'Annas Beitrag' }) });
    assert.equal((await t.req('PUT', `/api/posts/${c.json.id}`, { cookie: ben, body: post() })).status, 403);
    assert.equal((await t.req('DELETE', `/api/posts/${c.json.id}`, { cookie: ben })).status, 403);
    assert.equal((await t.req('GET', `/api/posts/${c.json.slug}`)).status, 200);
  });

  test('Entwurf-Sichtbarkeit', async () => {
    const c = await t.req('POST', '/api/posts', { cookie: anna, body: post({ title: 'Geheimer Entwurf', published: false }) });
    assert.equal(c.json.published, false);
    assert.equal((await t.req('GET', `/api/posts/${c.json.slug}`)).status, 404);
    assert.equal((await t.req('GET', `/api/posts/${c.json.slug}`, { cookie: ben })).status, 404);
    assert.equal((await t.req('GET', `/api/posts/${c.json.slug}`, { cookie: anna })).status, 200);
    const list = await t.req('GET', '/api/posts');
    assert.ok(!list.json.posts.some((p) => p.slug === c.json.slug));
    const mine = await t.req('GET', '/api/my/posts', { cookie: anna });
    assert.ok(mine.json.some((p) => p.slug === c.json.slug && p.published === false));
    const theirs = await t.req('GET', '/api/my/posts', { cookie: ben });
    assert.ok(!theirs.json.some((p) => p.slug === c.json.slug));
    const search = await t.req('GET', '/api/posts?q=geheimer');
    assert.equal(search.json.total, 0);
  });
});

describe('Suche, Tags, Paginierung', () => {
  let t, anna;
  before(async () => {
    t = await startInstance();
    anna = (await t.login('anna')).cookie;
    for (let i = 1; i <= 25; i++) {
      const r = await t.req('POST', '/api/posts', {
        cookie: anna,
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
  let t, anna;
  before(async () => {
    t = await startInstance();
    anna = (await t.login('anna')).cookie;
  });
  after(() => t.close());

  test('ohne Login 401', async () => {
    const r = await t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } });
    assert.equal(r.status, 401);
  });

  test('gültiges PNG: url, Auslieferung mit Content-Type', async () => {
    const r = await t.req('POST', '/api/uploads', { cookie: anna, raw: PNG, headers: { 'content-type': 'image/png' } });
    assert.equal(r.status, 201);
    assert.match(r.json.url, /^\/uploads\/[a-f0-9]{32}\.png$/);
    const get = await fetch(t.base + r.json.url);
    assert.equal(get.status, 200);
    assert.equal(get.headers.get('content-type'), 'image/png');
    assert.match(get.headers.get('cache-control'), /max-age/);
    assert.deepEqual(Buffer.from(await get.arrayBuffer()), PNG);
    const r2 = await t.req('POST', '/api/uploads', { cookie: anna, raw: PNG, headers: { 'content-type': 'image/png' } });
    assert.notEqual(r.json.url, r2.json.url);
  });

  test('gefälschter Typ: HTML als PNG deklariert 400, PNG als JPEG deklariert 400', async () => {
    const a = await t.req('POST', '/api/uploads', { cookie: anna, raw: '<script>alert(1)</script>', headers: { 'content-type': 'image/png' } });
    assert.equal(a.status, 400);
    const b = await t.req('POST', '/api/uploads', { cookie: anna, raw: PNG, headers: { 'content-type': 'image/jpeg' } });
    assert.equal(b.status, 400);
  });

  test('nicht erlaubter Content-Type: 415, leer: 400', async () => {
    const a = await t.req('POST', '/api/uploads', { cookie: anna, raw: 'x', headers: { 'content-type': 'image/svg+xml' } });
    assert.equal(a.status, 415);
    const b = await t.req('POST', '/api/uploads', { cookie: anna, raw: '', headers: { 'content-type': 'image/png' } });
    assert.equal(b.status, 400);
  });

  test('über 5 MB: 413', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    const r = await t.req('POST', '/api/uploads', { cookie: anna, raw: big, headers: { 'content-type': 'image/png' } });
    assert.equal(r.status, 413);
  });

  test('unbekannte oder ungültige Upload-Pfade: 404', async () => {
    assert.equal((await t.req('GET', '/uploads/' + 'a'.repeat(32) + '.png')).status, 404);
    assert.equal((await t.rawGet('/uploads/..%2Fsecret')).status, 404);
  });
});
