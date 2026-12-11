// Sprache der Oberfläche (ADR 0015): Wörterbuch vollständig, t() und Datumsformat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../lib/en.js';
import { anzahl, gespeicherteSprache, merkeSprache, setzeSprache, t } from '../lib/i18n.js';
import { formatDatum } from '../lib/format.js';
import { STANDARDTEXTE } from '../api.js';
import { GEHEIMWOERTER, KONAMI_TEXT, LOGO_TEXT } from '../lib/spass.js';

const SRC = fileURLToPath(new URL('..', import.meta.url));
function dateien(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'test' ? [] : dateien(p);
    return /\.jsx?$/.test(n) && n !== 'en.js' ? [p] : [];
  });
}

/** Alle Texte, die im Code als Literal durch t() oder anzahl() gehen. */
function schluesselImCode() {
  const re = /\b(?:t|anzahl)\((?:[a-zA-Z.]+, )?'((?:[^'\\]|\\.)*)'(?:, '((?:[^'\\]|\\.)*)')?/g;
  const alle = new Map();
  for (const datei of dateien(SRC)) {
    for (const m of readFileSync(datei, 'utf8').matchAll(re)) {
      for (const k of [m[1], m[2]]) if (k) alle.set(k, datei);
    }
  }
  return alle;
}

test('jeder Text der Oberfläche hat eine englische Übersetzung', () => {
  const schluessel = schluesselImCode();
  assert.ok(schluessel.size > 150, `nur ${schluessel.size} Texte gefunden, stimmt das Suchmuster noch?`);
  const fehlend = [...schluessel].filter(([k]) => !Object.hasOwn(EN, k)).map(([k, d]) => `${k}  (${d.slice(SRC.length)})`);
  assert.deepEqual(fehlend, []);
});

test('Texte aus Konstanten haben eine Übersetzung', () => {
  const texte = [...Object.values(STANDARDTEXTE), ...Object.values(GEHEIMWOERTER).map((g) => g.text), KONAMI_TEXT, LOGO_TEXT];
  assert.deepEqual(texte.filter((k) => !Object.hasOwn(EN, k)), []);
});

test('Platzhalter im Englischen passen zum Deutschen', () => {
  const platzhalter = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const [de, en] of Object.entries(EN)) assert.equal(platzhalter(en), platzhalter(de), de);
});

test('t(): Deutsch ist die Quelle, Englisch aus dem Wörterbuch, Werte werden eingesetzt', () => {
  assert.equal(t('Beitrag schreiben', undefined, 'de'), 'Beitrag schreiben');
  assert.equal(t('Beitrag schreiben', undefined, 'en'), 'Write a post');
  assert.equal(t('Gibt es nicht im Wörterbuch', undefined, 'en'), 'Gibt es nicht im Wörterbuch');
  assert.equal(t('Seite {n} von {gesamt}', { n: 2, gesamt: 5 }, 'en'), 'Page 2 of 5');
  assert.equal(t('von {name}', { name: 'A {n} B' }, 'en'), 'by A {n} B'); // eingesetzte Werte werden nicht weiter ersetzt
  assert.equal(anzahl(1, '{n} Kommentar', '{n} Kommentare', 'en'), '1 comment');
  assert.equal(anzahl(3, '{n} Kommentar', '{n} Kommentare', 'de'), '3 Kommentare');
});

test('Sprache setzen und merken', () => {
  assert.equal(setzeSprache('en'), 'en');
  assert.equal(t('Suchen'), 'Search');
  assert.equal(setzeSprache('fr'), 'de');
  assert.equal(t('Suchen'), 'Suchen');
  const speicher = new Map();
  const ls = { getItem: (k) => speicher.get(k) ?? null, setItem: (k, v) => speicher.set(k, v) };
  assert.equal(gespeicherteSprache(ls), null);
  assert.equal(merkeSprache('en', ls), true);
  assert.equal(gespeicherteSprache(ls), 'en');
  ls.setItem('wg-sprache', 'xx');
  assert.equal(gespeicherteSprache(ls), null);
  const kaputt = { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); } };
  assert.equal(gespeicherteSprache(kaputt), null);
  assert.equal(merkeSprache('en', kaputt), false);
});

test('Datum auf Deutsch und Englisch', () => {
  assert.equal(formatDatum('2026-11-30T12:00:00.000Z', 'de'), '30. November 2026');
  assert.equal(formatDatum('2026-03-01T12:00:00.000Z', 'en'), '1 March 2026');
});
