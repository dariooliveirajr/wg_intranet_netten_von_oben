// Passwortsperre der Nur-Lese-Ansicht (deploy/cloudflare/lesesperre.js), mit nachgebautem env.ASSETS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker, { COOKIE, PASSWORT_SHA256, cookieWert, sichererPfad } from '../deploy/cloudflare/lesesperre.js';

const ASSETS = { fetch: async (req) => new Response(`datei:${new URL(req.url).pathname}`, { status: 200, headers: { 'Content-Type': 'text/plain' } }) };
// Das echte Passwort steht nirgends im Repository, die Tests setzen ihr eigenes per Secret.
const env = { ASSETS, WG_LESE_PASSWORT: 'test-passwort' };
const BASIS = 'https://wg.example.pages.dev';
const anmelden = (passwort, weiter = '/', e = env) => worker.fetch(new Request(`${BASIS}/__anmelden`, {
  method: 'POST', body: new URLSearchParams({ passwort, weiter }), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
}), e);

test('ohne Cookie: nur die Passwortseite, keine Daten', async () => {
  for (const pfad of ['/', '/daten/posts.json', '/uploads/bild.jpg', '/app.js', '/blog']) {
    const res = await worker.fetch(new Request(BASIS + pfad), env);
    assert.equal(res.status, 401, pfad);
    const text = await res.text();
    assert.match(text, /name="passwort"/);
    assert.doesNotMatch(text, /datei:/);
    assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
  }
  assert.equal((await worker.fetch(new Request(BASIS + '/favicon.svg'), env)).status, 200);
});

test('falsches Passwort: 401 mit Hinweis, kein Cookie', async () => {
  const res = await anmelden('falsch');
  assert.equal(res.status, 401);
  assert.equal(res.headers.get('Set-Cookie'), null);
  assert.match(await res.text(), /nicht das richtige Passwort/);
});

test('richtiges Passwort: Cookie, Weiterleitung, danach Zugriff', async () => {
  const res = await anmelden('test-passwort', '/blog?seite=2');
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('Location'), '/blog?seite=2');
  const cookie = res.headers.get('Set-Cookie');
  assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/);
  const wert = cookie.split(';')[0];
  const ok = await worker.fetch(new Request(BASIS + '/daten/posts.json', { headers: { Cookie: `x=1; ${wert}` } }), env);
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), 'datei:/daten/posts.json');
  assert.equal(ok.headers.get('X-Frame-Options'), 'DENY');
  const gefaelscht = await worker.fetch(new Request(BASIS + '/', { headers: { Cookie: `${COOKIE}=abc` } }), env);
  assert.equal(gefaelscht.status, 401);
});

test('Secret WG_LESE_PASSWORT ersetzt das Passwort, alte Cookies verfallen', async () => {
  const e = { ASSETS, WG_LESE_PASSWORT: 'neu-und-lang' };
  assert.equal((await anmelden('test-passwort', '/', e)).status, 401);
  assert.equal((await anmelden('neu-und-lang', '/', e)).status, 303);
  const alt = `${COOKIE}=${await cookieWert(createHash('sha256').update('test-passwort').digest('hex'))}`;
  assert.equal((await worker.fetch(new Request(BASIS + '/', { headers: { Cookie: alt } }), e)).status, 401);
});

test('ohne Secret gilt der Hash im Repository; Weiterleitung nur auf eigene Pfade', async () => {
  assert.match(PASSWORT_SHA256, /^[0-9a-f]{64}$/);
  const ohne = { ASSETS };
  assert.equal((await anmelden('test-passwort', '/', ohne)).status, 401);
  const ok = `${COOKIE}=${await cookieWert(PASSWORT_SHA256)}`;
  assert.equal((await worker.fetch(new Request(BASIS + '/', { headers: { Cookie: ok } }), ohne)).status, 200);
  for (const boese of ['https://boese.example', '//boese.example', '/\\boese.example', 'javascript:alert(1)', '/__anmelden']) assert.equal(sichererPfad(boese), '/');
  assert.equal(sichererPfad('/vorschlaege/3'), '/vorschlaege/3');
});
