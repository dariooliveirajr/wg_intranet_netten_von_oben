import { useTitel } from '../hooks.js';
import { Link } from '../router.jsx';
import { t } from '../lib/i18n.js';

export default function NichtGefunden({ text = t('Diese Seite gibt es nicht. Vielleicht ein Tippfehler, vielleicht wurde sie abgerissen.') }) {
  useTitel('404');
  return (
    <div className="container--text abschnitt seite">
      <div className="karte karte--gerade">
        <p className="fehler-nr" aria-hidden="true">404</p>
        <h1 className="karte__titel">{t('Hier ist nichts')}</h1>
        <p>{text}</p>
        <p className="klein">{t('Vielleicht ist sie gerade beim Pilates.')}</p>
        <Link className="btn" to="/">{t('Zur Startseite')}</Link>
      </div>
    </div>
  );
}
