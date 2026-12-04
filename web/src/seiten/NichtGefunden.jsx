import { useTitel } from '../hooks.js';
import { Link } from '../router.jsx';

export default function NichtGefunden({ text = 'Diese Seite gibt es nicht. Vielleicht ein Tippfehler, vielleicht wurde sie abgerissen.' }) {
  useTitel('404');
  return (
    <div className="container--text abschnitt seite">
      <div className="karte karte--gerade">
        <p className="fehler-nr" aria-hidden="true">404</p>
        <h1 className="karte__titel">Hier ist nichts</h1>
        <p>{text}</p>
        <p className="klein">Oder sie ist so underground, dass es sie offiziell nie gab.</p>
        <Link className="btn" to="/">Zur Startseite</Link>
      </div>
    </div>
  );
}
