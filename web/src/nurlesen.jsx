// Bausteine der Nur-Lese-Ansicht (ADR 0012): Stempel, „Komm vorbei“-Hinweis, Stand der Daten.
import { api } from './api.js';
import { useLaden, useTitel } from './hooks.js';
import { Link } from './router.jsx';
import { formatDatum } from './lib/format.js';

export const STEMPEL_TEXT = 'Nur Lesezugriff';

export function Stempel({ klein = false }) {
  return <span className={`stempel${klein ? ' stempel--klein' : ''}`} role="img" aria-label={`Stempel: ${STEMPEL_TEXT}`}>{STEMPEL_TEXT}</span>;
}

/** Der freundliche Hinweis, dass Mitmachen nur bei uns im WLAN geht. */
export function KommVorbei({ ebene = 2, titel = 'Mitschreiben? Komm vorbei!' }) {
  const H = `h${ebene}`;
  return (
    <div className="karte karte--gerade komm-vorbei">
      <H className="karte__titel">{titel}</H>
      <p>
        Das hier ist unsere Nur-Lese-Ansicht für Freund:innen. Beiträge schreiben, abstimmen und mitdiskutieren
        geht nur in unserem WLAN. Heißt: Du musst uns schon besuchen kommen.
      </p>
      <p>
        Das WLAN-Passwort gibt es gegen einen Hafer-Matcha, eine Platte, von der wir noch nie gehört haben,
        oder eine richtig gute Geschichte. Bitte laut klingeln, wir wohnen oben.
      </p>
      <p className="klein">Und nein, es gibt keinen Login. Das wäre ja voll kommerziell.</p>
    </div>
  );
}

/** Ersatz für Editor und „Neuer Vorschlag“ in der Nur-Lese-Ansicht. */
export function KommVorbeiSeite() {
  useTitel('Nur bei uns im WLAN');
  return (
    <div className="container--text abschnitt seite">
      <h1 className="graffiti">Nur bei uns im WLAN</h1>
      <KommVorbei titel="Schreiben geht nur vor Ort" />
      <p className="mehr"><Link className="btn btn--sekundaer" to="/">Zur Startseite</Link></p>
    </div>
  );
}

/** „Stand: …“ aus daten/stand.json. */
export function Stand() {
  const l = useLaden(() => api.stand(), []);
  const datum = l.daten?.erstellt ? formatDatum(l.daten.erstellt) : '';
  return (
    <p className="footer__stand">
      Nur-Lese-Ansicht für Freund:innen{datum ? <>. Stand: <time dateTime={l.daten.erstellt}>{datum}</time></> : null}.
    </p>
  );
}
