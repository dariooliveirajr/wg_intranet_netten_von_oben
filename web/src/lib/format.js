// Kleine, reine Hilfsfunktionen (ohne DOM), damit sie sich leicht testen lassen.
import { holeSprache } from './i18n.js';

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11-30T12:00:00.000Z" -> "30. November 2026", auf Englisch "30 November 2026" (Zeitzone Europe/Berlin). */
export function formatDatum(wert, sprache = holeSprache()) {
  if (!wert) return '';
  const d = new Date(wert);
  if (Number.isNaN(d.getTime())) return '';
  let teile;
  try {
    teile = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'numeric', year: 'numeric' })
      .formatToParts(d).reduce((a, t) => ({ ...a, [t.type]: t.value }), {});
  } catch {
    teile = { day: d.getDate(), month: d.getMonth() + 1, year: d.getFullYear() };
  }
  const m = Number(teile.month) - 1;
  return sprache === 'en' ? `${Number(teile.day)} ${MONTHS[m]} ${teile.year}` : `${Number(teile.day)}. ${MONATE[m]} ${teile.year}`;
}

/** Wert für <time datetime>: nur das Datum. */
export function isoTag(wert) {
  const d = new Date(wert);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

export const MAX_TAGS = 8;
export const MAX_TAG_LAENGE = 30;

/** "Haushalt, Kochen  politik" -> ["haushalt","kochen","politik"]; Komma oder Zeilenumbruch trennen. */
export function tagsAusText(text) {
  const liste = String(text || '').split(/[,\n;]+/).map((t) => t.trim().toLowerCase().replace(/\s+/g, '-').replace(/^#/, '')).filter(Boolean);
  return [...new Set(liste)].map((t) => t.slice(0, MAX_TAG_LAENGE)).slice(0, MAX_TAGS);
}

export function tagsAlsText(tags) {
  return (tags || []).join(', ');
}

/** Anzahl Seiten bei Gesamtzahl und Seitengröße (mindestens 1). */
export function seitenAnzahl(total, pageSize) {
  return Math.max(1, Math.ceil((total || 0) / (pageSize || 10)));
}

/** Seitenzahlen mit Lücken: [1, '…', 4, 5, 6, '…', 12]. */
export function seitenListe(aktuell, gesamt) {
  const s = new Set([1, gesamt, aktuell - 1, aktuell, aktuell + 1]);
  const nummern = [...s].filter((n) => n >= 1 && n <= gesamt).sort((a, b) => a - b);
  const aus = [];
  nummern.forEach((n, i) => {
    if (i > 0 && n - nummern[i - 1] > 1) aus.push('…');
    aus.push(n);
  });
  return aus;
}

/** Nur lokale Upload-Pfade sind als Bildquelle erlaubt. */
export function istUploadPfad(url) {
  return typeof url === 'string' && /^\/uploads\/[A-Za-z0-9._-]+$/.test(url);
}

/** Fokuspunkt des Titelbilds { x, y } (Prozent) -> CSS `object-position`; ohne Fokus undefined (Bildmitte). */
export function fokusPosition(fokus) {
  return fokus && Number.isInteger(fokus.x) && Number.isInteger(fokus.y) ? `${fokus.x}% ${fokus.y}%` : undefined;
}

const prozent = (v) => Math.min(100, Math.max(0, Math.round(v)));

/** Klick auf das Bild -> Fokuspunkt; `rect` ist das Ergebnis von getBoundingClientRect(). */
export function fokusAusKlick(x, y, rect) {
  if (!rect || !rect.width || !rect.height) return null;
  return { x: prozent(((x - rect.left) / rect.width) * 100), y: prozent(((y - rect.top) / rect.height) * 100) };
}

const PFEILE = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Pfeiltaste -> verschobener Fokuspunkt (Start: Bildmitte); andere Tasten -> null. */
export function fokusPerTaste(fokus, taste, schritt = 5) {
  const p = PFEILE[taste];
  if (!p) return null;
  const f = fokus || { x: 50, y: 50 };
  return { x: prozent(f.x + p[0] * schritt), y: prozent(f.y + p[1] * schritt) };
}
