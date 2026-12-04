// Bearbeitungstoken und Namen im Browser (localStorage, jederzeit mit try/catch: es kann gesperrt sein).
const TOKEN_PRAEFIX = 'wg-edit-token:';
const NAME_SCHLUESSEL = 'wg-autorname';
const STIMME_SCHLUESSEL = 'wg-stimmkennung';

/** Der localStorage, oder null, wenn er fehlt oder gesperrt ist (z. B. privater Modus, Cookies aus). */
export function lokalerSpeicher() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const probe = '__wg_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

export function holeToken(id, speicher = lokalerSpeicher()) {
  try {
    return speicher?.getItem(TOKEN_PRAEFIX + id) || '';
  } catch {
    return '';
  }
}

/** true, wenn der Token gespeichert werden konnte. */
export function merkeToken(id, token, speicher = lokalerSpeicher()) {
  try {
    if (!speicher || !token) return false;
    speicher.setItem(TOKEN_PRAEFIX + id, token);
    return speicher.getItem(TOKEN_PRAEFIX + id) === token;
  } catch {
    return false;
  }
}

export function vergissToken(id, speicher = lokalerSpeicher()) {
  try {
    speicher?.removeItem(TOKEN_PRAEFIX + id);
  } catch {
    // egal
  }
}

export function holeName(speicher = lokalerSpeicher()) {
  try {
    return speicher?.getItem(NAME_SCHLUESSEL) || '';
  } catch {
    return '';
  }
}

export function merkeName(name, speicher = lokalerSpeicher()) {
  try {
    speicher?.setItem(NAME_SCHLUESSEL, name);
  } catch {
    // egal
  }
}

/** Liest den Token aus "#bearbeiten=<token>"; leer, wenn keiner da ist oder er nicht plausibel aussieht. */
export function tokenAusHash(hash) {
  const m = /^#?bearbeiten=([A-Za-z0-9_-]{20,100})$/.exec(String(hash || ''));
  return m ? m[1] : '';
}

/** Bearbeitungslink zum Aufheben oder Weitergeben (der Token steht im Fragment und geht nie an den Server). */
export function bearbeitenLink(slug, token, ursprung = '') {
  return `${ursprung}/beitrag/${encodeURIComponent(slug)}#bearbeiten=${token}`;
}

/** Zufällige Kennung (base64url). */
export function zufallsKennung(bytes = 24) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  let s = '';
  for (const b of a) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

let fluechtigeKennung = '';
/**
 * Anonyme Stimmkennung dieses Browsers für Vorschläge (ADR 0011). Wird beim ersten Abstimmen angelegt.
 * Ist der Speicher gesperrt, gilt eine Kennung nur bis zum Neuladen.
 */
export function holeStimmkennung(speicher = lokalerSpeicher()) {
  try {
    const da = speicher?.getItem(STIMME_SCHLUESSEL);
    if (da && /^[A-Za-z0-9_-]{20,100}$/.test(da)) return da;
    const neu = zufallsKennung();
    if (speicher) { speicher.setItem(STIMME_SCHLUESSEL, neu); return neu; }
  } catch {
    // gesperrt: flüchtig weiter
  }
  fluechtigeKennung ||= zufallsKennung();
  return fluechtigeKennung;
}
