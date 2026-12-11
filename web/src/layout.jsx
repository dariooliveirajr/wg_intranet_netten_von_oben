import { useEffect, useState } from 'react';
import { Link, useRoute } from './router.jsx';
import { useModeration } from './auth.jsx';
import { Meldung } from './components.jsx';
import { useNurLesen } from './modus.jsx';
import { Stand, Stempel } from './nurlesen.jsx';
import { t } from './lib/i18n.js';
import { SprachUmschalter } from './sprache.jsx';

const AKTIV = {
  start: ['start'],
  blog: ['blog', 'beitrag'],
  schreiben: ['editor-neu'],
  vorschlaege: ['vorschlaege', 'vorschlag', 'vorschlag-neu'],
};
function aktiv(route, key) { return AKTIV[key].includes(route.name) ? { 'aria-current': 'page' } : {}; }

export function Navigation() {
  const route = useRoute();
  const nurLesen = useNurLesen();
  const [offen, setOffen] = useState(false);
  useEffect(() => { setOffen(false); }, [route.pfad]);

  return (
    <header className="nav">
      <div className="container nav__innen">
        <Link className="nav__marke" to="/">
          <img src="/signet.svg" alt="" width="45" height="45" />
          <span>Die Netten von Oben</span>
        </Link>
        <button type="button" className="nav__umschalter" aria-expanded={offen} aria-controls="hauptmenue" onClick={() => setOffen((o) => !o)}>
          {offen ? t('Schließen') : t('Menü')}
        </button>
        <nav aria-label={t('Hauptnavigation')} id="hauptmenue" className={`nav__menue${offen ? ' nav__menue--offen' : ''}`}>
          <ul className="nav__liste">
            <li><Link className="nav__link" to="/" {...aktiv(route, 'start')}>{t('Start')}</Link></li>
            <li><Link className="nav__link" to="/blog" {...aktiv(route, 'blog')}>Blog</Link></li>
            <li><Link className="nav__link" to="/vorschlaege" {...aktiv(route, 'vorschlaege')}>{t('Vorschläge')}</Link></li>
            <li><Link className="nav__link" to="/#apps">Apps</Link></li>
            <li><SprachUmschalter /></li>
            {nurLesen
              ? <li><Stempel klein /></li>
              : <li><Link className="btn nav__schreiben" to="/editor" {...aktiv(route, 'schreiben')}>{t('Beitrag schreiben')}</Link></li>}
          </ul>
        </nav>
      </div>
    </header>
  );
}

/** Kleiner Moderationszugang im Footer; nur sichtbar, wenn der Server Moderation eingerichtet hat. */
export function ModerationZugang() {
  const { moderation, admin, anmelden, abmelden } = useModeration();
  const [offen, setOffen] = useState(false);
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);
  if (!moderation) return null;

  if (admin) {
    return (
      <p className="footer__moderation">
        <span>{t('Moderation ist aktiv: Du kannst jeden Beitrag bearbeiten und löschen.')}</span>{' '}
        <button type="button" className="footer__knopf" onClick={() => abmelden().catch(() => {})}>{t('Moderation beenden')}</button>
      </p>
    );
  }
  const senden = async (e) => {
    e.preventDefault();
    setSendet(true); setFehler('');
    try { await anmelden(passwort); setPasswort(''); setOffen(false); }
    catch (err) { setFehler(err.message); }
    setSendet(false);
  };
  return (
    <div className="footer__moderation">
      <button type="button" className="footer__knopf" aria-expanded={offen} aria-controls="moderation-formular" onClick={() => setOffen((o) => !o)}>Moderation</button>
      {offen && (
        <form id="moderation-formular" className="footer__formular" onSubmit={senden} noValidate>
          <p>{t('Nur für die Moderation der WG. Das Passwort kennt, wer den Server betreibt.')}</p>
          <div aria-live="polite">{fehler && <Meldung art="fehler">{fehler}</Meldung>}</div>
          <label htmlFor="moderation-passwort">{t('Moderationspasswort')}</label>
          <div className="footer__zeile">
            <input id="moderation-passwort" type="password" autoComplete="current-password" value={passwort} onChange={(e) => setPasswort(e.target.value)} required />
            <button className="btn btn--sekundaer" type="submit" disabled={sendet || !passwort}>{sendet ? t('Prüft …') : t('Anmelden')}</button>
          </div>
        </form>
      )}
    </div>
  );
}

export function Footer() {
  const nurLesen = useNurLesen();
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__raster">
          <div>
            <p className="footer__titel">Die Netten von Oben</p>
            <p>{t('Das Intranet unserer WG. Läuft bei uns im Haus, im WLAN, ohne Cloud und ohne Werbung.')}</p>
          </div>
          <div>
            <p className="footer__titel">{t('Hier lang')}</p>
            <ul className="liste-schlicht">
              <li><Link to="/blog">Blog</Link></li>
              <li><Link to="/vorschlaege">{t('Vorschläge')}</Link></li>
              <li><Link to="/#apps">Apps</Link></li>
              <li><Link to="/#haltung">{t('Unsere Haltung')}</Link></li>
              <li><a href="/styleguide.html">Styleguide</a></li>
            </ul>
          </div>
          <div>
            <p className="footer__titel">{t('Unsere Haltung')}</p>
            <p>{t('Kein Platz für Nazis. Alle Menschen willkommen. Gegen Krieg und Polizeigewalt.')}</p>
          </div>
        </div>
        <p className="footer__klein">{t('Gemalt, gebaut und gepflegt von den Netten von Oben.')}</p>
        {nurLesen ? <Stand /> : <ModerationZugang />}
      </div>
    </footer>
  );
}
