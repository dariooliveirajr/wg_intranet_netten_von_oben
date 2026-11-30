import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startInstance } from './testutil.js';

describe('Static-Server', () => {
  let t;
  before(async () => (t = await startInstance()));
  after(() => t.close());

  test('Startseite und Content-Types', async () => {
    const r = await t.req('GET', '/');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^text\/html/);
    assert.equal(r.headers.get('cache-control'), 'no-cache');
    const css = await t.req('GET', '/style.css');
    assert.match(css.headers.get('content-type'), /^text\/css/);
    const js = await t.req('GET', '/assets/app-ABCD1234.js');
    assert.match(js.headers.get('content-type'), /^text\/javascript/);
  });

  test('Cache-Header: gehashte Assets langlebig', async () => {
    const js = await t.req('GET', '/assets/app-ABCD1234.js');
    assert.match(js.headers.get('cache-control'), /max-age=31536000.*immutable/);
  });

  test('SPA-Fallback für Routen ohne Dateiendung', async () => {
    for (const p of ['/blog', '/blog/mein-beitrag', '/editor/neu']) {
      const r = await t.req('GET', p);
      assert.equal(r.status, 200, p);
      assert.match(r.text, /<title>WG<\/title>/);
    }
  });

  test('fehlende Datei mit Endung: 404, kein Fallback; /api bekommt keinen Fallback', async () => {
    assert.equal((await t.req('GET', '/assets/fehlt.js')).status, 404);
    const api = await t.req('GET', '/api/nix');
    assert.equal(api.status, 404);
    assert.ok(api.json.error);
  });

  test('Pfad-Traversal wird abgewehrt', async () => {
    const paths = [
      '/../package.json',
      '/..%2fpackage.json',
      '/%2e%2e/package.json',
      '/%2e%2e%2f%2e%2e%2fpackage.json',
      '/assets/../../package.json',
      '/..%5cpackage.json',
      '/%00',
      '/assets/%2e%2e/%2e%2e/secret',
    ];
    for (const p of paths) {
      const r = await t.rawGet(p);
      assert.ok(!r.text.includes('wg-intranet'), p);
      assert.ok(!r.text.includes('"scripts"'), p);
      assert.ok(r.status === 404 || r.status === 400 || r.status === 200, p);
      if (r.status === 200) assert.match(r.text, /<title>WG<\/title>/, p);
    }
    // Datenverzeichnis (Secret, DB) liegt außerhalb von web/dist und ist nicht erreichbar
    const s = await t.rawGet('/..%2fdata%2fsecret');
    assert.ok(!/^[0-9a-f]{96}/.test(s.text));
  });

  test('POST auf statische Pfade: 405', async () => {
    assert.equal((await t.req('POST', '/blog', { body: {} })).status, 405);
  });
});

describe('Static-Server ohne Build', () => {
  let t;
  before(async () => (t = await startInstance({ web: false })));
  after(() => t.close());

  test('ohne index.html: 404 JSON, API läuft', async () => {
    assert.equal((await t.req('GET', '/')).status, 404);
    assert.equal((await t.req('GET', '/api/health')).status, 200);
  });
});
