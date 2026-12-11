// Sprache der Oberfläche (ADR 0015). Deutsch ist die Quelle: Jeder Text steht im Code auf Deutsch und
// geht durch t(). Auf Englisch schlägt t() ihn im Wörterbuch nach (lib/en.js); fehlt er dort, bleibt er Deutsch.
// Inhalte (Beiträge, Kommentare, Vorschläge) werden nicht übersetzt.
import { EN } from './en.js';

export const SPRACHEN = ['de', 'en'];
const SCHLUESSEL = 'wg-sprache';
let aktuell = 'de';

/** Die Sprache, in der gerade angezeigt wird. Gesetzt wird sie nur von App (über setzeSprache). */
export function holeSprache() { return aktuell; }

/** Setzt die Sprache für t(); unbekannte Werte werden Deutsch. Liefert die gesetzte Sprache. */
export function setzeSprache(sprache) {
  aktuell = SPRACHEN.includes(sprache) ? sprache : 'de';
  return aktuell;
}

function lokalerSpeicher() {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
}

/** Gemerkte Sprache dieses Browsers oder null. Ohne Wahl gilt Deutsch. */
export function gespeicherteSprache(speicher = lokalerSpeicher()) {
  try {
    const s = speicher?.getItem(SCHLUESSEL);
    return SPRACHEN.includes(s) ? s : null;
  } catch { return null; }
}

export function merkeSprache(sprache, speicher = lokalerSpeicher()) {
  try { speicher?.setItem(SCHLUESSEL, sprache); return true; } catch { return false; }
}

/**
 * Übersetzt einen deutschen Text in die aktuelle Sprache und setzt Werte ein: t('Seite {n}', { n: 2 }).
 * `sprache` nur für Tests oder Sonderfälle angeben.
 */
export function t(text, werte, sprache = aktuell) {
  let s = sprache === 'en' && Object.hasOwn(EN, text) ? EN[text] : text;
  if (werte) s = s.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(werte, k) ? String(werte[k]) : m));
  return s;
}

/** Einzahl oder Mehrzahl: anzahl(n, '{n} Kommentar', '{n} Kommentare'). */
export function anzahl(n, eins, mehrere, sprache = aktuell) {
  return t(n === 1 ? eins : mehrere, { n }, sprache);
}
