// Markdown-Parser ohne HTML (ADR 0005): Text -> AST. Rohes HTML bleibt Text.
// Unterstützt: Überschriften, Absätze, fett, kursiv, Code, Zitate, Listen, Links, Bilder, Trennlinie.

const SICHERE_PROTOKOLLE = ['http:', 'https:', 'mailto:'];

/** Prüft Links: nur http, https, mailto und relative Pfade (nicht "//host"). */
export function sichereUrl(url, { nurBild = false } = {}) {
  if (typeof url !== 'string') return null;
  // Steuerzeichen und Leerraum entfernen, damit "java\nscript:" nicht durchrutscht
  const rein = url.trim().replace(/[\u0000-\u001f\u007f-\u009f\s\u200b-\u200f\u2028\u2029\ufeff]/g, '');
  if (!rein) return null;
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*:)/.exec(rein);
  if (m) {
    const p = m[1].toLowerCase();
    if (!SICHERE_PROTOKOLLE.includes(p)) return null;
    if (nurBild && p === 'mailto:') return null;
    return rein;
  }
  if (rein.startsWith('//') || rein.startsWith('\\') || rein.includes('\\')) return null;
  if (rein.includes(':') && !/^[/#?.]/.test(rein)) return null; // z. B. "foo:bar" ohne Schema-Erlaubnis
  return rein;
}

const ESCAPABLE = '\\`*_{}[]()#+-.!>~|';

function findeSchliessende(text, start, auf, zu) {
  let tiefe = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { i++; continue; }
    if (c === auf) tiefe++;
    else if (c === zu) { if (tiefe === 0) return i; tiefe--; }
  }
  return -1;
}

/** Link-Ziel "(url "titel")" lesen; liefert { url, ende } oder null. */
function parseZiel(text, start) {
  if (text[start] !== '(') return null;
  const ende = findeSchliessende(text, start + 1, '(', ')');
  if (ende === -1) return null;
  let inhalt = text.slice(start + 1, ende).trim();
  inhalt = inhalt.replace(/\s+(?:"[^"]*"|'[^']*')$/, '');
  if (inhalt.startsWith('<') && inhalt.endsWith('>')) inhalt = inhalt.slice(1, -1);
  return { url: inhalt, ende: ende + 1 };
}

function wortGrenzeDavor(text, i) {
  return i === 0 || /[\s([{>"'„“]/.test(text[i - 1]) || /[^\p{L}\p{N}]/u.test(text[i - 1]);
}

export function parseInline(text) {
  const knoten = [];
  let puffer = '';
  const leeren = () => { if (puffer) { knoten.push({ typ: 'text', wert: puffer }); puffer = ''; } };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\' && i + 1 < text.length && ESCAPABLE.includes(text[i + 1])) { puffer += text[i + 1]; i += 2; continue; }
    if (c === '\n') { // harter Umbruch: zwei Leerzeichen am Zeilenende
      if (/ {2,}$/.test(puffer)) { puffer = puffer.replace(/ +$/, ''); leeren(); knoten.push({ typ: 'br' }); }
      else puffer += ' ';
      i++; continue;
    }
    if (c === '`') {
      let n = 1; while (text[i + n] === '`') n++;
      const zaun = '`'.repeat(n);
      const ende = text.indexOf(zaun, i + n);
      if (ende !== -1) {
        leeren();
        knoten.push({ typ: 'code', wert: text.slice(i + n, ende).replace(/^ (.*) $/, '$1') });
        i = ende + n; continue;
      }
      puffer += zaun; i += n; continue;
    }
    if (c === '!' && text[i + 1] === '[') {
      const ende = findeSchliessende(text, i + 2, '[', ']');
      const ziel = ende !== -1 ? parseZiel(text, ende + 1) : null;
      if (ziel) {
        leeren();
        const src = sichereUrl(ziel.url, { nurBild: true });
        const alt = text.slice(i + 2, ende);
        if (src) knoten.push({ typ: 'bild', src, alt });
        else knoten.push({ typ: 'text', wert: alt });
        i = ziel.ende; continue;
      }
    }
    if (c === '[') {
      const ende = findeSchliessende(text, i + 1, '[', ']');
      const ziel = ende !== -1 ? parseZiel(text, ende + 1) : null;
      if (ziel) {
        leeren();
        const href = sichereUrl(ziel.url);
        const kinder = parseInline(text.slice(i + 1, ende));
        if (href) knoten.push({ typ: 'link', href, kinder });
        else knoten.push(...kinder);
        i = ziel.ende; continue;
      }
    }
    if (c === '*' || c === '_') {
      const doppelt = text[i + 1] === c;
      const marke = doppelt ? c + c : c;
      const innen = i + marke.length;
      const davorOk = c === '*' || wortGrenzeDavor(text, i);
      if (davorOk && innen < text.length && !/\s/.test(text[innen])) {
        let ende = innen;
        let gefunden = -1;
        while ((ende = text.indexOf(marke, ende)) !== -1) {
          const davorChar = text[ende - 1];
          const danach = text[ende + marke.length];
          const danachOk = c === '*' || !danach || /[^\p{L}\p{N}]/u.test(danach);
          if (ende > innen && !/\s/.test(davorChar) && davorChar !== '\\' && danachOk && !(doppelt === false && danach === c)) { gefunden = ende; break; }
          ende += 1;
        }
        if (gefunden !== -1) {
          leeren();
          knoten.push({ typ: doppelt ? 'fett' : 'kursiv', kinder: parseInline(text.slice(innen, gefunden)) });
          i = gefunden + marke.length; continue;
        }
      }
    }
    puffer += c; i++;
  }
  leeren();
  return knoten;
}

const RE_LISTE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const RE_UEBERSCHRIFT = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RE_TRENNER = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const RE_ZAUN = /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)\s*$/;

function istBlockStart(zeile) {
  return RE_UEBERSCHRIFT.test(zeile) || RE_TRENNER.test(zeile) || RE_ZAUN.test(zeile) || /^ {0,3}>/.test(zeile) || RE_LISTE.test(zeile);
}

function einrueckung(s) { return s.replace(/\t/g, '    ').length - s.replace(/\t/g, '    ').trimStart().length; }

function baueListe(zeilen, start, basis) {
  const m0 = RE_LISTE.exec(zeilen[start]);
  const geordnet = /\d/.test(m0[2][0]);
  const liste = { typ: 'liste', geordnet, beginn: geordnet ? parseInt(m0[2], 10) : 1, punkte: [] };
  let i = start;
  while (i < zeilen.length) {
    const m = RE_LISTE.exec(zeilen[i]);
    if (!m) break;
    const ein = einrueckung(m[1]);
    if (ein < basis) break;
    if (ein > basis) { // Unterliste am letzten Punkt anhängen
      const letzter = liste.punkte[liste.punkte.length - 1];
      if (!letzter) break;
      const [unter, naechst] = baueListe(zeilen, i, ein);
      letzter.unterlisten.push(unter);
      i = naechst; continue;
    }
    if (/\d/.test(m[2][0]) !== geordnet) break;
    const punkt = { kinder: parseInline(m[3]), unterlisten: [] };
    i++;
    // Fortsetzungszeilen (eingerückt, kein neuer Listenpunkt)
    while (i < zeilen.length && zeilen[i].trim() && !RE_LISTE.test(zeilen[i]) && einrueckung(zeilen[i]) > basis) {
      punkt.kinder.push({ typ: 'text', wert: ' ' }, ...parseInline(zeilen[i].trim()));
      i++;
    }
    liste.punkte.push(punkt);
  }
  return [liste, i];
}

export function parseMarkdown(quelle) {
  const zeilen = String(quelle || '').replace(/\r\n?/g, '\n').split('\n');
  const bloecke = [];
  let i = 0;
  while (i < zeilen.length) {
    const z = zeilen[i];
    if (!z.trim()) { i++; continue; }

    const zaun = RE_ZAUN.exec(z);
    if (zaun) {
      const marke = zaun[1];
      const code = [];
      i++;
      while (i < zeilen.length && !new RegExp(`^ {0,3}${marke[0]}{${marke.length},}\\s*$`).test(zeilen[i])) { code.push(zeilen[i]); i++; }
      i++;
      bloecke.push({ typ: 'codeblock', sprache: zaun[2] || '', wert: code.join('\n') });
      continue;
    }
    const ue = RE_UEBERSCHRIFT.exec(z);
    if (ue) { bloecke.push({ typ: 'ueberschrift', stufe: ue[1].length, kinder: parseInline(ue[2]) }); i++; continue; }
    if (RE_TRENNER.test(z)) { bloecke.push({ typ: 'trenner' }); i++; continue; }
    if (/^ {0,3}>/.test(z)) {
      const innen = [];
      while (i < zeilen.length && /^ {0,3}>/.test(zeilen[i])) { innen.push(zeilen[i].replace(/^ {0,3}> ?/, '')); i++; }
      bloecke.push({ typ: 'zitat', kinder: parseMarkdown(innen.join('\n')) });
      continue;
    }
    if (RE_LISTE.test(z)) {
      const [liste, ende] = baueListe(zeilen, i, einrueckung(RE_LISTE.exec(z)[1]));
      bloecke.push(liste);
      i = Math.max(ende, i + 1);
      continue;
    }
    const absatz = [z];
    i++;
    while (i < zeilen.length && zeilen[i].trim() && !istBlockStart(zeilen[i])) { absatz.push(zeilen[i]); i++; }
    bloecke.push({ typ: 'absatz', kinder: parseInline(absatz.join('\n')) });
  }
  return bloecke;
}
