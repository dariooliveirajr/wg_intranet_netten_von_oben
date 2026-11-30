import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { useTitel } from '../hooks.js';
import { Link, useNavigate, useRoute } from '../router.jsx';
import { Laden, Meldung } from '../components.jsx';
import { istInternerPfad } from '../lib/routes.js';

export function LoginFormular({ beiLogin, fehler, sendet }) {
  const [name, setName] = useState('');
  const [passwort, setPasswort] = useState('');
  return (
    <form className="karte karte--gerade login-karte" onSubmit={(e) => { e.preventDefault(); beiLogin(name.trim(), passwort); }} noValidate>
      <h1 className="karte__titel">Anmelden</h1>
      <p>Konten legen wir Bewohner:innen selbst an. Frag in der WG nach Deinem Zugang.</p>
      <div aria-live="polite">{fehler && <Meldung art="fehler">{fehler}</Meldung>}</div>
      <div className="formular-feld">
        <label htmlFor="login-name">Name</label>
        <input id="login-name" name="name" autoComplete="username" autoCapitalize="none" required value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="formular-feld">
        <label htmlFor="login-passwort">Passwort</label>
        <input id="login-passwort" name="password" type="password" autoComplete="current-password" required value={passwort} onChange={(e) => setPasswort(e.target.value)} />
      </div>
      <button className="btn" type="submit" disabled={sendet || !name || !passwort}>{sendet ? 'Meldet an …' : 'Anmelden'}</button>
    </form>
  );
}

export default function Login() {
  useTitel('Anmelden');
  const { nutzer, login } = useAuth();
  const navigate = useNavigate();
  const { query } = useRoute();
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);
  const weiter = istInternerPfad(query.weiter) ? query.weiter : '/meine-beitraege';

  if (nutzer === undefined) return <div className="container abschnitt"><Laden /></div>;
  if (nutzer) {
    return (
      <div className="container--text abschnitt seite">
        <div className="karte karte--gerade">
          <h1 className="karte__titel">Du bist angemeldet</h1>
          <p>Hallo {nutzer.name}!</p>
          <Link className="btn" to="/meine-beitraege">Meine Beiträge</Link>
        </div>
      </div>
    );
  }
  const senden = async (name, passwort) => {
    setSendet(true); setFehler('');
    try { await login(name, passwort); navigate(weiter, { ersetzen: true }); }
    catch (e) { setFehler(e.message); setSendet(false); }
  };
  return (
    <div className="container--text abschnitt seite">
      <LoginFormular beiLogin={senden} fehler={fehler} sendet={sendet} />
    </div>
  );
}
