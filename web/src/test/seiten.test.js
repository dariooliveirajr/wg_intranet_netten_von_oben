import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { laden } from './helfer.js';

const E = await laden(fileURLToPath(new URL('./render-eintrag.jsx', import.meta.url)));
const renderToString = (el) => E.renderToString(el).replace(/<!-- -->/g, '');

const post = {
  id: 3, slug: 'kochen-fuer-alle', title: 'Kochen für alle <b>', excerpt: 'Es gab Linsen.', author: 'tester',
  tags: ['kochen', 'küche'], coverImage: '/uploads/abc.png', published: true,
  createdAt: '2026-11-30T12:00:00.000Z', updatedAt: '2026-11-30T12:00:00.000Z', body: '# Hallo\n\nText mit [Link](javascript:alert(1)).\n\n- eins\n- zwei',
};
const mitRouter = (kind, nutzer) => h(E.RouterProvider, { url: '/' }, h(E.AuthProvider, { startNutzer: nutzer }, kind));

for (const [url, erwartet] of [
  ['/', 'Die Netten von Oben'], ['/blog', 'Blog'], ['/blog/x', 'Beitrag wird geladen'], ['/login', 'Anmelden'],
  ['/meine-beitraege', 'Bitte melde Dich an'], ['/editor', 'Bitte melde Dich an'], ['/nichts', 'Hier ist nichts'],
]) {
  test(`App ${url} rendert ohne Absturz (abgemeldet)`, () => {
    const out = renderToString(h(E.App, { url, nutzer: null }));
    assert.match(out, new RegExp(erwartet));
    assert.match(out, /<main id="inhalt"/);
    assert.match(out, /Hauptnavigation/);
  });
}

test('App: angemeldet zeigt Meine Beiträge, Editor rendert', () => {
  assert.match(renderToString(h(E.App, { url: '/meine-beitraege', nutzer: { id: 1, name: 'tester' } })), /Neuer Beitrag/);
  const ed = renderToString(h(E.App, { url: '/editor', nutzer: { id: 1, name: 'tester' } }));
  assert.match(ed, /Textformatierung/);
  assert.match(ed, /for="ed-titel"/);
  assert.match(ed, /Vorschau/);
});

test('Startseite: Haltung mit allen Stickern, Hero mit Logo', () => {
  const out = renderToString(h(E.Haltung));
  for (const s of ['kein-platz-fuer-nazis', 'gegen-krieg', 'stoppt-polizeigewalt', 'queer-willkommen', 'alle-menschen-willkommen']) assert.ok(out.includes(`${s}.svg`), s);
  assert.match(out, /Gegen Faschismus/);
  assert.match(renderToString(mitRouter(h(E.Willkommen))), /logo-transparent\.svg/);
});

test('Apps-Raster: Daten, Leerzustand, Fehler, Laden', () => {
  const R = (p) => renderToString(mitRouter(h(E.AppsAbschnitt, p)));
  const apps = [{ name: 'Blog', description: 'Neuigkeiten', url: '/blog', icon: '✎' }, { name: 'Extern', description: 'x', url: 'https://example.org', icon: '' }];
  const out = R({ apps, laedt: false });
  assert.match(out, /Neuigkeiten/);
  assert.match(out, /rel="noopener noreferrer"/);
  assert.match(R({ apps: [], laedt: false }), /Noch keine Apps/);
  assert.match(R({ fehler: new Error('kaputt'), laedt: false }), /role="alert"[^]*kaputt/);
  assert.match(R({ laedt: true }), /role="status"/);
});

test('Blog-Liste: Karten, Escaping, leer, Fehler', () => {
  const R = (p) => renderToString(mitRouter(h(E.BlogListe, { seite: 1, q: '', tag: '', ...p })));
  const out = R({ daten: { posts: [post], total: 25, page: 1, pageSize: 10 } });
  assert.match(out, /Kochen für alle &lt;b&gt;/);
  assert.ok(!out.includes('<b>'));
  assert.match(out, /30\. November 2026/);
  assert.match(out, /#kochen/);
  assert.match(out, /Seite 3/);
  assert.match(R({ daten: { posts: [], total: 0, page: 1, pageSize: 10 }, q: 'xyz' }), /Nichts gefunden/);
  assert.match(R({ daten: { posts: [], total: 0, page: 1, pageSize: 10 } }), /Noch keine Beiträge/);
  assert.match(R({ fehler: new Error('Nope') }), /Nope/);
  assert.match(R({ laedt: true }), /Beiträge werden geladen/);
});

test('Beitragsseite: Markdown sicher, Buttons nur für Autor:in, Entwurf-Hinweis', () => {
  const R = (p) => renderToString(mitRouter(h(E.BeitragAnsicht, { post, ...p })));
  const out = R({ eigener: true });
  assert.match(out, /<h1 class="beitrag__titel">/);
  assert.match(out, /<h2>Hallo<\/h2>/);
  assert.ok(!out.includes('javascript:'));
  assert.match(out, /Bearbeiten/);
  assert.match(out, /Löschen/);
  assert.ok(!R({ eigener: false }).includes('Löschen'));
  assert.match(R({ eigener: false, post: { ...post, published: false } }), /Entwurf/);
});

test('Login-Formular: Labels und Fehler', () => {
  const out = renderToString(h(E.LoginFormular, { beiLogin() {}, fehler: 'Name oder Passwort stimmt nicht.' }));
  assert.match(out, /for="login-name"/);
  assert.match(out, /for="login-passwort"/);
  assert.match(out, /role="alert"/);
  assert.match(out, /autoComplete="current-password"|autocomplete="current-password"/);
});

test('Meine Beiträge: Entwürfe werden markiert', () => {
  const out = renderToString(mitRouter(h(E.Beitragstabelle, { posts: [post, { ...post, id: 4, published: false, title: 'Geheim' }] })));
  assert.match(out, /Veröffentlicht/);
  assert.match(out, /Entwurf/);
  assert.match(out, /\/editor\/4/);
});

test('Editor: bestehender Beitrag füllt das Formular, Vorschau nutzt den Renderer', () => {
  const start = { title: 'Titel', body: '## Unter\n\n**fett**', tagsText: 'a, b', coverImage: '/uploads/x.png', published: true };
  const out = renderToString(mitRouter(h(E.EditorFormular, { start, istNeu: false, postId: 3 })));
  assert.match(out, /value="Titel"/);
  assert.match(out, /<strong>fett<\/strong>/);
  assert.match(out, /checked/);
  assert.match(out, /Cover entfernen/);
  assert.match(out, /Erkannt: #a #b/);
  assert.ok(!out.includes('Ungespeicherte Änderungen'));
});
