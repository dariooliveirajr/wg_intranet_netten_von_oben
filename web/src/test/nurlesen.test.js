import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { laden } from './helfer.js';

const E = await laden(fileURLToPath(new URL('./render-eintrag.jsx', import.meta.url)));
const renderToString = (el) => E.renderToString(el).replace(/<!-- -->/g, '');
const R = (url, nurLesen = true) => renderToString(h(E.App, { url, moderation: { admin: false, moderation: true }, nurLesen }));

test('Nur-Lese-Ansicht: Stempel statt „Beitrag schreiben“, Komm-vorbei-Hinweis, keine Moderation', () => {
  const out = R('/');
  assert.match(out, /aria-label="Stempel: Nur Lesezugriff"/);
  assert.match(out, /Mitschreiben\? Komm vorbei!/);
  assert.match(out, /WLAN-Passwort/);
  assert.doesNotMatch(out, /Beitrag schreiben/);
  assert.doesNotMatch(out, />Moderation</);
  assert.match(out, /Nur-Lese-Ansicht für Freund:innen/);
  const normal = R('/', false);
  assert.match(normal, /Beitrag schreiben/);
  assert.doesNotMatch(normal, /Stempel/);
  assert.doesNotMatch(normal, /Komm vorbei/);
});

test('Nur-Lese-Ansicht: Schreibseiten werden zu „Nur bei uns im WLAN“', () => {
  for (const url of ['/editor', '/editor/x', '/vorschlaege/neu']) {
    const out = R(url);
    assert.match(out, /Nur bei uns im WLAN/, url);
    assert.doesNotMatch(out, /Dein Name/, url);
  }
});

test('Nur-Lese-Ansicht: Vorschläge ohne „Vorschlag machen“, mit Hinweis aufs WLAN', () => {
  const ro = R('/vorschlaege');
  assert.doesNotMatch(ro, /Vorschlag machen/);
  assert.match(ro, /Mitstimmen kannst Du nur bei uns im WLAN/);
  assert.match(R('/vorschlaege', false), /Vorschlag machen/);
});

test('Schnappschuss-Abfragen: wie die API (Suche, Tag, Seiten, Weiterleitung, 404)', () => {
  const S = E.Snapshot;
  const posts = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, slug: `p${i + 1}`, title: `Titel ${i + 1}`, body: i === 3 ? 'Linsen!' : 'Text', tags: i % 2 ? ['kochen'] : [],
    createdAt: `2026-11-${String(i + 1).padStart(2, '0')}T10:00:00Z`,
  }));
  const daten = { posts, redirects: { alt: 'p2' } };
  const s1 = S.postsListe(daten, {});
  assert.equal(s1.total, 12);
  assert.equal(s1.posts.length, 10);
  assert.equal(s1.posts[0].slug, 'p12');
  assert.equal(s1.posts[0].body, undefined);
  assert.equal(S.postsListe(daten, { page: 2 }).posts.length, 2);
  assert.deepEqual(S.postsListe(daten, { q: 'LINSEN' }).posts.map((p) => p.slug), ['p4']);
  assert.equal(S.postsListe(daten, { tag: 'kochen' }).total, 6);
  assert.equal(S.postNachSlug(daten, 'p3').title, 'Titel 3');
  assert.deepEqual(S.postNachSlug(daten, 'alt'), { redirectTo: 'p2' });
  assert.throws(() => S.postNachSlug(daten, 'nix'), (e) => e.status === 404);

  const sug = [
    { id: 1, title: 'A', body: '', status: 'offen', votes: 1, commentCount: 5, createdAt: '2026-11-01T00:00:00Z', comments: [] },
    { id: 2, title: 'B', body: 'matcha', status: 'geplant', votes: 4, commentCount: 0, createdAt: '2026-11-02T00:00:00Z', comments: [] },
    { id: 3, title: 'C', body: '', status: 'erledigt', votes: 9, commentCount: 1, createdAt: '2026-11-03T00:00:00Z', comments: [] },
  ];
  const v = S.vorschlaegeListe({ suggestions: sug }, {});
  assert.deepEqual(v.suggestions.map((s) => s.id), [2, 1]);
  assert.deepEqual(v.counts, { offen: 2, geschlossen: 1, alle: 3 });
  assert.equal(v.suggestions[0].comments, undefined);
  assert.deepEqual(S.vorschlaegeListe({ suggestions: sug }, { zustand: 'alle', sort: 'diskutiert' }).suggestions.map((s) => s.id), [1, 3, 2]);
  assert.deepEqual(S.vorschlaegeListe({ suggestions: sug }, { zustand: 'geschlossen' }).suggestions.map((s) => s.id), [3]);
  assert.deepEqual(S.vorschlaegeListe({ suggestions: sug }, { q: 'matcha' }).counts, { offen: 1, geschlossen: 0, alle: 1 });
  assert.equal(S.vorschlagNachId({ suggestions: sug }, '2').title, 'B');
  assert.throws(() => S.vorschlagNachId({ suggestions: sug }, 9), (e) => e.status === 404);
});
