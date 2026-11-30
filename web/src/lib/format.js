// Kleine, reine Hilfsfunktionen (ohne DOM), damit sie sich leicht testen lassen.
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

/** "2026-11-30T12:00:00.000Z" -> "30. November 2026" (Zeitzone Europe/Berlin). */
export function formatDatum(wert) {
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
  return `${Number(teile.day)}. ${MONATE[Number(teile.month) - 1]} ${teile.year}`;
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
