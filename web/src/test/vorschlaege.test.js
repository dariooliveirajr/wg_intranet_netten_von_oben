import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { laden } from './helfer.js';

const E = await laden(fileURLToPath(new URL('./render-eintrag.jsx', import.meta.url)));
const renderToString = (el) => E.renderToString(el).replace(/<!-- -->/g, '');
const KEINE_MODERATION = { admin: false, moderation: false };
const mitRouter = (kind, moderation = KEINE_MODERATION) => h(E.RouterProvider, { url: '/' }, h(E.ModerationProvider, { startStatus: moderation }, kind));

const vorschlag = {
  id: 7, title: 'Putzplan <b>digital</b>', author: '<img src=x>', status: 'geplant', votes: 4, voted: true, commentCount: 2,
  createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z',
};
const daten = { suggestions: [vorschlag], total: 1, page: 1, pageSize: 20, zustand: 'offen', sort: 'beliebt', counts: { offen: 1, geschlossen: 3, alle: 4 } };

test('Routen /vorschlaege, /vorschlaege/neu und /vorschlaege/:id rendern', () => {
  for (const [url, erwartet] of [['/vorschlaege', 'Vorschläge werden geladen'], ['/vorschlaege/neu', 'Vorschlag einreichen'], ['/vorschlaege/3', 'Vorschlag wird geladen']]) {
    const out = renderToString(h(E.App, { url, moderation: KEINE_MODERATION }));
    assert.match(out, new RegExp(erwartet), url);
  }
});

test('Navigation enthält „Vorschläge“ und markiert sie als aktiv', () => {
  const out = renderToString(h(E.App, { url: '/vorschlaege/neu', moderation: KEINE_MODERATION }));
  const nav = /<nav[^]*?<\/nav>/.exec(out)[0];
  assert.match(nav, /href="\/vorschlaege" class="nav__link" aria-current="page">Vorschläge</);
});

test('Liste: Reiter mit Zählern, Stimmknopf mit aria-pressed, Escaping', () => {
  const out = renderToString(mitRouter(h(E.VorschlagListe, { daten, filter: { zustand: '', sort: '', q: '' } })));
  assert.match(out, /aria-label="Status der Vorschläge"/);
  assert.match(out, /aria-current="page">Offen <span class="reiter__zahl">1</);
  assert.match(out, /Geschlossen <span class="reiter__zahl">3</);
  assert.match(out, /href="\/vorschlaege\?zustand=geschlossen"/);
  assert.match(out, /aria-pressed="true"/);
  assert.match(out, /Stimme für „Putzplan &lt;b&gt;digital&lt;\/b&gt;“ zurücknehmen \(4 Stimmen\)/);
  assert.match(out, /status--geplant">Geplant/);
  assert.match(out, /href="\/vorschlaege\/7"/);
  assert.ok(!out.includes('<b>digital'));
  assert.ok(!out.includes('<img src=x'));
});

test('Liste: leer, Fehler, Laden', () => {
  const R = (p) => renderToString(mitRouter(h(E.VorschlagListe, { filter: { q: '' }, ...p })));
  const leer = R({ daten: { ...daten, suggestions: [], total: 0 } });
  assert.match(leer, /Noch keine Vorschläge/);
  assert.match(leer, /href="\/vorschlaege\/neu"/);
  assert.match(R({ fehler: new Error('kaputt') }), /kaputt/);
  assert.match(R({ laedt: true }), /Vorschläge werden geladen/);
});

test('Stimmknopf ohne eigene Stimme', () => {
  const out = renderToString(mitRouter(h(E.StimmKnopf, { vorschlag: { ...vorschlag, voted: false, votes: 1 } })));
  assert.match(out, /aria-pressed="false"/);
  assert.match(out, /Für „[^“]*“ stimmen \(1 Stimme\)/);
});

test('Ansicht: Diskussion mit Kommentaren und Statuswechsel, Markdown sicher, Aktionen nur mit Recht', () => {
  const v = {
    ...vorschlag, body: 'Text mit [Link](javascript:alert(1))',
    comments: [
      { id: 1, kind: 'kommentar', author: 'Ben', body: '**Ja!**', createdAt: '2026-12-02T10:00:00.000Z' },
      { id: 2, kind: 'status', author: 'Moderation', body: 'geplant', createdAt: '2026-12-02T11:00:00.000Z' },
    ],
  };
  const R = (p) => renderToString(mitRouter(h(E.VorschlagAnsicht, { vorschlag: v, ...p })));
  const out = R({ darfAendern: false, aktionen: h('p', null, 'AKTIONEN') });
  assert.match(out, /id="diskussion"/);
  assert.match(out, /<strong>Ja!<\/strong>/);
  assert.match(out, /hat den Status auf <span class="status status--geplant">Geplant<\/span> gesetzt/);
  assert.ok(!out.includes('javascript:'));
  assert.doesNotMatch(out, /AKTIONEN/);
  assert.doesNotMatch(out, />Löschen</);
  assert.match(out, /#7/);
  assert.match(R({ darfAendern: true, aktionen: h('p', null, 'AKTIONEN') }), /AKTIONEN/);
  assert.match(R({ darfAendern: false, kommentarTokens: { 1: true } }), />Löschen</);
  assert.match(R({ darfAendern: false, admin: true }), /Eintrag entfernen/);
  assert.match(R({ darfAendern: false, vorschlag: { ...v, comments: [] } }), /Noch keine Kommentare/);
});

test('Formular: Felder mit Labels', () => {
  const out = renderToString(mitRouter(h(E.VorschlagFormular, { start: { authorName: '', title: '', body: '' } })));
  for (const id of ['vs-name', 'vs-titel', 'vs-text']) assert.match(out, new RegExp(`for="${id}"`));
  assert.match(out, /Vorschlag einreichen<\/button>/);
});

test('Stimmkennung: wird angelegt, bleibt stabil, geht auch ohne Speicher', () => {
  const T = E.Token;
  const speicher = new Map();
  const fake = { getItem: (k) => speicher.get(k) ?? null, setItem: (k, v) => speicher.set(k, v), removeItem: (k) => speicher.delete(k) };
  const a = T.holeStimmkennung(fake);
  assert.match(a, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(T.holeStimmkennung(fake), a);
  const kaputt = { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); } };
  const b = T.holeStimmkennung(kaputt);
  assert.match(b, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(T.holeStimmkennung(kaputt), b);
});
