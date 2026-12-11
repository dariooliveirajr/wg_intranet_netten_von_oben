// Bausteine der Nur-Lese-Ansicht (ADR 0012): Stempel, „Komm vorbei“-Hinweis, Stand der Daten.
import { api } from './api.js';
import { useLaden, useTitel } from './hooks.js';
import { Link } from './router.jsx';
import { formatDatum } from './lib/format.js';
import { t } from './lib/i18n.js';

export const STEMPEL_TEXT = 'Nur Lesezugriff';

export function Stempel({ klein = false }) {
  return <span className={`stempel${klein ? ' stempel--klein' : ''}`} role="img" aria-label={t('Stempel: {text}', { text: t(STEMPEL_TEXT) })}>{t(STEMPEL_TEXT)}</span>;
}

/** Der freundliche Hinweis, dass Mitmachen nur bei uns im WLAN geht. */
export function KommVorbei({ ebene = 2, titel = t('Mitschreiben? Komm vorbei!') }) {
  const H = `h${ebene}`;
  return (
    <div className="karte karte--gerade komm-vorbei">
      <H className="karte__titel">{titel}</H>
      <p>{t('Das hier ist unsere Nur-Lese-Ansicht für Freund:innen. Beiträge schreiben, abstimmen und mitdiskutieren geht nur in unserem WLAN. Heißt: Du musst uns schon besuchen kommen.')}</p>
      <p>{t('Das WLAN-Passwort gibt es gegen einen Hafer-Matcha, eine Platte, von der wir noch nie gehört haben, oder eine richtig gute Geschichte. Bitte laut klingeln, wir wohnen oben.')}</p>
      <p className="klein">{t('Und nein, ein Login gibt es nicht. Nur Klingeln.')}</p>
    </div>
  );
}

/** Ersatz für Editor und „Neuer Vorschlag“ in der Nur-Lese-Ansicht. */
export function KommVorbeiSeite() {
  useTitel(t('Nur bei uns im WLAN'));
  return (
    <div className="container--text abschnitt seite">
      <h1 className="graffiti">{t('Nur bei uns im WLAN')}</h1>
      <KommVorbei titel={t('Schreiben geht nur vor Ort')} />
      <p className="mehr"><Link className="btn btn--sekundaer" to="/">{t('Zur Startseite')}</Link></p>
    </div>
  );
}

/** „Stand: …“ aus daten/stand.json. */
export function Stand() {
  const l = useLaden(() => api.stand(), []);
  const datum = l.daten?.erstellt ? formatDatum(l.daten.erstellt) : '';
  return (
    <p className="footer__stand">
      {t('Nur-Lese-Ansicht für Freund:innen')}{datum ? <>. {t('Stand:')} <time dateTime={l.daten.erstellt}>{datum}</time></> : null}.
    </p>
  );
}
