// Reine Textfunktionen für die Werkzeugleiste des Editors.
import { t } from './i18n.js';

/** Markiert Auswahl mit vor/nach (fett, kursiv, Link). Ohne Auswahl wird der Platzhalter eingefügt und markiert. */
export function umschliessen(text, start, ende, vor, nach, platzhalter = '') {
  const auswahl = text.slice(start, ende) || platzhalter;
  const neu = text.slice(0, start) + vor + auswahl + nach + text.slice(ende);
  return { text: neu, start: start + vor.length, ende: start + vor.length + auswahl.length };
}

/** Link: [Text](adresse). Die Adresse wird markiert, damit man sie direkt überschreiben kann. */
export function linkEinfuegen(text, start, ende, adresse = 'https://') {
  const beschriftung = text.slice(start, ende) || t('Linktext');
  const neu = text.slice(0, start) + `[${beschriftung}](${adresse})` + text.slice(ende);
  const a = start + beschriftung.length + 3;
  return { text: neu, start: a, ende: a + adresse.length };
}

/** Setzt ein Präfix vor jede betroffene Zeile ("## ", "- "). Hat die Zeile es schon, wird es entfernt. */
export function zeilenPraefix(text, start, ende, praefix, nummeriert = false) {
  const von = text.lastIndexOf('\n', start - 1) + 1;
  let bis = text.indexOf('\n', ende);
  if (bis === -1) bis = text.length;
  const zeilen = text.slice(von, bis).split('\n');
  const alleHaben = zeilen.every((z) => (nummeriert ? /^\d+\. /.test(z) : z.startsWith(praefix)));
  const neu = zeilen.map((z, i) => {
    if (nummeriert) return alleHaben ? z.replace(/^\d+\. /, '') : `${i + 1}. ${z.replace(/^\d+\. /, '')}`;
    return alleHaben ? z.slice(praefix.length) : praefix + z;
  }).join('\n');
  return { text: text.slice(0, von) + neu + text.slice(bis), start: von, ende: von + neu.length };
}

/** Fügt Text an der Cursorposition ein, auf eigener Zeile, wenn blockweise. */
export function einfuegen(text, start, ende, einzufuegen, block = false) {
  let vor = '';
  let nach = '';
  if (block) {
    if (start > 0 && text[start - 1] !== '\n') vor = '\n\n';
    else if (start > 1 && text[start - 2] !== '\n') vor = '\n';
    nach = '\n\n';
  }
  const neu = text.slice(0, start) + vor + einzufuegen + nach + text.slice(ende);
  const pos = start + vor.length + einzufuegen.length + nach.length;
  return { text: neu, start: pos, ende: pos };
}

export const ERLAUBTE_BILDER = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const MAX_UPLOAD = 5 * 1024 * 1024;

/** Liefert einen Fehlertext oder null. */
export function pruefeBild(datei) {
  if (!datei) return t('Keine Datei gewählt.');
  if (!ERLAUBTE_BILDER.includes(datei.type)) return t('Nur JPEG, PNG, WebP und GIF sind erlaubt.');
  if (datei.size > MAX_UPLOAD) return t('Das Bild ist größer als 5 MB.');
  return null;
}
