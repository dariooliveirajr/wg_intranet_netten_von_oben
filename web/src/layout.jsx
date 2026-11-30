import { useEffect, useState } from 'react';
import { Link, useNavigate, useRoute } from './router.jsx';
import { useAuth } from './auth.jsx';

const AKTIV = {
  start: ['start'],
  blog: ['blog', 'beitrag'],
  meine: ['meine', 'editor', 'editor-neu'],
  login: ['login'],
};
function aktiv(route, key) { return AKTIV[key].includes(route.name) ? { 'aria-current': 'page' } : {}; }

export function Navigation() {
  const route = useRoute();
  const navigate = useNavigate();
  const { nutzer, logout } = useAuth();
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
          {offen ? 'Schließen' : 'Menü'}
        </button>
        <nav aria-label="Hauptnavigation" id="hauptmenue" className={`nav__menue${offen ? ' nav__menue--offen' : ''}`}>
          <ul className="nav__liste">
            <li><Link className="nav__link" to="/" {...aktiv(route, 'start')}>Start</Link></li>
            <li><Link className="nav__link" to="/blog" {...aktiv(route, 'blog')}>Blog</Link></li>
            <li><Link className="nav__link" to="/#apps">Apps</Link></li>
            {nutzer ? (
              <>
                <li><Link className="nav__link" to="/meine-beitraege" {...aktiv(route, 'meine')}>Meine Beiträge</Link></li>
                <li>
                  <button type="button" className="nav__link nav__knopf" onClick={async () => { await logout(); navigate('/'); }}>
                    Abmelden<span className="sr-only"> ({nutzer.name})</span>
                  </button>
                </li>
              </>
            ) : nutzer === null ? (
              <li><Link className="nav__link" to="/login" {...aktiv(route, 'login')}>Anmelden</Link></li>
            ) : null}
          </ul>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__raster">
          <div>
            <p className="footer__titel">Die Netten von Oben</p>
            <p>Das Intranet unserer WG. Läuft bei uns im Haus, im WLAN, ohne Cloud und ohne Werbung.</p>
          </div>
          <div>
            <p className="footer__titel">Hier lang</p>
            <ul className="liste-schlicht">
              <li><Link to="/blog">Blog</Link></li>
              <li><Link to="/#apps">Apps</Link></li>
              <li><Link to="/#haltung">Unsere Haltung</Link></li>
              <li><a href="/styleguide.html">Styleguide</a></li>
            </ul>
          </div>
          <div>
            <p className="footer__titel">Unsere Haltung</p>
            <p>Kein Platz für Nazis. Alle Menschen willkommen. Gegen Krieg und Polizeigewalt.</p>
          </div>
        </div>
        <p className="footer__klein">Gemalt, gebaut und gepflegt von den Netten von Oben.</p>
      </div>
    </footer>
  );
}
