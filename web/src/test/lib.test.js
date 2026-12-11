import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRoute, parseUrl, baueQuery, istInternerPfad } from '../lib/routes.js';
import { formatDatum, isoTag, tagsAusText, tagsAlsText, seitenAnzahl, seitenListe, istUploadPfad, fokusPosition, fokusAusKlick, fokusPerTaste } from '../lib/format.js';
import { umschliessen, linkEinfuegen, zeilenPraefix, einfuegen, pruefeBild } from '../lib/editor.js';
import { fehlertext } from '../api.js';

test('Router: Pfadabgleich', () => {
  assert.equal(matchRoute('/').name, 'start');
  assert.equal(matchRoute('/blog').name, 'blog');
  assert.equal(matchRoute('/blog/').name, 'blog');
  assert.deepEqual(matchRoute('/blog/mein-erster-beitrag').params, { slug: 'mein-erster-beitrag' });
  assert.equal(matchRoute('/blog/mein-erster-beitrag').name, 'beitrag');
  assert.equal(matchRoute('/editor').name, 'editor-neu');
  assert.deepEqual(matchRoute('/editor/7').params, { slug: '7' });
  assert.equal(matchRoute('/login').name, '404');
  assert.equal(matchRoute('/meine-beitraege').name, '404');
  assert.equal(matchRoute('/beitrag/mein-slug').params.slug, 'mein-slug');
  assert.equal(matchRoute('/editor/mein-slug').params.slug, 'mein-slug');
});

test('Router: 404, Query, kaputte Kodierung', () => {
  assert.equal(matchRoute('/gibt-es-nicht').name, '404');
  assert.equal(matchRoute('/blog/a/b').name, '404');
  assert.equal(matchRoute('/blog/%E0%A4%A').name, '404');
  assert.deepEqual(matchRoute('/blog?page=2&q=k%C3%BCche&tag=x').query, { page: '2', q: 'küche', tag: 'x' });
  assert.deepEqual(matchRoute('/blog/hallo%20welt').params, { slug: 'hallo welt' });
  assert.deepEqual(parseUrl('/#apps'), { pfad: '/', query: {} });
});

test('Router: Query bauen, interne Pfade', () => {
  assert.equal(baueQuery({ page: 2, q: '', tag: 'a b' }), '?page=2&tag=a+b');
  assert.equal(baueQuery({}), '');
  assert.ok(istInternerPfad('/blog'));
  assert.ok(!istInternerPfad('//evil.de'));
  assert.ok(!istInternerPfad('https://a.de'));
  assert.ok(!istInternerPfad('/api/posts'));
  assert.ok(!istInternerPfad('/uploads/a.png'));
});

test('Datum auf Deutsch', () => {
  assert.equal(formatDatum('2026-11-30T12:00:00.000Z'), '30. November 2026');
  assert.equal(formatDatum('2026-03-01T10:00:00Z'), '1. März 2026');
  assert.equal(formatDatum('2026-12-31T23:30:00Z'), '1. Januar 2027'); // Berlin
  assert.equal(formatDatum(''), '');
  assert.equal(formatDatum('kaputt'), '');
  assert.equal(isoTag('2026-11-30T12:00:00Z'), '2026-11-30');
});

test('Tags', () => {
  assert.deepEqual(tagsAusText('Haushalt, Kochen  politik,, #Küche'), ['haushalt', 'kochen-politik', 'küche']);
  assert.deepEqual(tagsAusText('a, A, a'), ['a']);
  assert.equal(tagsAusText('x'.repeat(50))[0].length, 30);
  assert.equal(tagsAusText('1,2,3,4,5,6,7,8,9,10').length, 8);
  assert.deepEqual(tagsAusText(null), []);
  assert.equal(tagsAlsText(['a', 'b']), 'a, b');
});

test('Paginierung', () => {
  assert.equal(seitenAnzahl(0, 10), 1);
  assert.equal(seitenAnzahl(21, 10), 3);
  assert.deepEqual(seitenListe(1, 3), [1, 2, 3]);
  assert.deepEqual(seitenListe(6, 12), [1, '…', 5, 6, 7, '…', 12]);
  assert.deepEqual(seitenListe(1, 1), [1]);
});

test('Upload-Pfade', () => {
  assert.ok(istUploadPfad('/uploads/abc123.png'));
  assert.ok(!istUploadPfad('/uploads/../x'));
  assert.ok(!istUploadPfad('https://x.de/a.png'));
});

test('Editor-Werkzeuge', () => {
  assert.deepEqual(umschliessen('Hallo Welt', 6, 10, '**', '**'), { text: 'Hallo **Welt**', start: 8, ende: 12 });
  const leer = umschliessen('', 0, 0, '*', '*', 'kursiv');
  assert.equal(leer.text, '*kursiv*');
  assert.equal(leer.text.slice(leer.start, leer.ende), 'kursiv');
  const l = linkEinfuegen('Siehe hier', 6, 10);
  assert.equal(l.text, 'Siehe [hier](https://)');
  assert.equal(l.text.slice(l.start, l.ende), 'https://');
  assert.equal(zeilenPraefix('a\nb\nc', 2, 4, '- ').text, 'a\n- b\n- c');
  assert.equal(zeilenPraefix('- a', 0, 0, '- ').text, 'a');
  assert.equal(zeilenPraefix('a\nb', 0, 3, '', true).text, '1. a\n2. b');
  assert.equal(zeilenPraefix('Titel', 2, 2, '## ').text, '## Titel');
  assert.equal(einfuegen('Text', 4, 4, '![a](/u/x.png)', true).text, 'Text\n\n![a](/u/x.png)\n\n');
  assert.equal(pruefeBild({ type: 'image/png', size: 100 }), null);
  assert.ok(pruefeBild({ type: 'image/svg+xml', size: 100 }));
  assert.ok(pruefeBild({ type: 'image/png', size: 6 * 1024 * 1024 }));
  assert.ok(pruefeBild(null));
});

test('API-Fehlertexte', () => {
  assert.equal(fehlertext(400, { error: 'Der Titel fehlt.' }), 'Der Titel fehlt.');
  assert.match(fehlertext(429, null), /Zu viele/);
  assert.match(fehlertext(500, null), /Server/);
  assert.match(fehlertext(413, {}), /5 MB/);
});

test('Fokuspunkt des Titelbilds: CSS-Position, Klick, Pfeiltasten', () => {
  assert.equal(fokusPosition({ x: 30, y: 10 }), '30% 10%');
  assert.equal(fokusPosition({ x: 0, y: 100 }), '0% 100%');
  for (const ohne of [null, undefined, {}, { x: 1.5, y: 2 }, { x: '3', y: 4 }]) assert.equal(fokusPosition(ohne), undefined);
  const rect = { left: 100, top: 50, width: 200, height: 100 };
  assert.deepEqual(fokusAusKlick(150, 75, rect), { x: 25, y: 25 });
  assert.deepEqual(fokusAusKlick(0, 999, rect), { x: 0, y: 100 }); // außerhalb: auf den Rand begrenzt
  assert.equal(fokusAusKlick(1, 1, { left: 0, top: 0, width: 0, height: 0 }), null);
  assert.deepEqual(fokusPerTaste(null, 'ArrowUp'), { x: 50, y: 45 });
  assert.deepEqual(fokusPerTaste({ x: 98, y: 3 }, 'ArrowRight'), { x: 100, y: 3 });
  assert.deepEqual(fokusPerTaste({ x: 10, y: 3 }, 'ArrowUp', 1), { x: 10, y: 2 });
  assert.equal(fokusPerTaste({ x: 10, y: 10 }, 'Enter'), null);
});
