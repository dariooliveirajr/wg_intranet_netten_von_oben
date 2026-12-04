import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { laden } from './helfer.js';

const E = await laden(fileURLToPath(new URL('./render-eintrag.jsx', import.meta.url)));
const renderToString = (el) => E.renderToString(el).replace(/<!-- -->/g, '');

test('Startseite: Abschnitt „Wir sind ja sooo alternativ“ mit allen Stickern, Kleingedrucktes zugeklappt', () => {
  const out = renderToString(h(E.App, { url: '/', moderation: { admin: false, moderation: false } }));
  assert.match(out, /Wir sind ja sooo alternativ/);
  for (const t of ['Secondhand-Liebe', 'Wir versuchen vegan', 'Musikgeschmack: Regie', 'Chef de Pasta', 'Kreative WG', 'Pilates &amp; Matcha']) assert.ok(out.includes(t), t);
  assert.match(out, /So macht das eine Diva/);
  for (const raus of [/cool genug/, /Kommerz/, /underground/, /Mehrwegbecher/]) assert.doesNotMatch(out, raus);
  assert.match(out, /Belgischen Viertel/);
  assert.match(out, /Walgesänge/);
  assert.match(out, /aria-expanded="false" aria-controls="klein-musik"/);
  assert.match(out, /id="klein-musik" class="alternativ__klein" hidden=""/);
  assert.match(out, /class="easter-egg" role="status"/);
});

test('Easter Eggs: Konami-Code und Geheimwörter werden erkannt, auch nach Vertippern', () => {
  const S = E.Spass;
  const e = S.folgenErkenner({ konami: S.KONAMI, matcha: 'matcha', pop: 'pop' });
  const tippe = (keys) => keys.map((k) => e.taste(k)).filter(Boolean);
  assert.deepEqual(tippe(['x', ...S.KONAMI]), ['konami']);
  assert.deepEqual(tippe([...'xxmatcha']), ['matcha']);
  assert.deepEqual(tippe([...'MATCHA']), ['matcha']);
  assert.deepEqual(tippe([...'po', 'Shift', 'p']), []);
  assert.deepEqual(tippe([...'pop']), ['pop']);
  for (const w of Object.keys(S.GEHEIMWOERTER)) assert.ok(S.GEHEIMWOERTER[w].text);
});

test('Easter Eggs: fünf schnelle Klicks aufs Logo, langsame zählen nicht', () => {
  const klick = E.Spass.klickZaehler(5, 2000);
  assert.deepEqual([0, 100, 200, 300].map((t) => klick(t)), [false, false, false, false]);
  assert.equal(klick(400), true);
  const langsam = E.Spass.klickZaehler(5, 2000);
  assert.deepEqual([0, 1000, 2500, 4000, 5500].map((t) => langsam(t)), [false, false, false, false, false]);
});
