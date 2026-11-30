import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLaden, useTitel } from '../hooks.js';
import { Link } from '../router.jsx';
import { Datum, FehlerBox, Laden, Leer } from '../components.jsx';

export function Beitragstabelle({ posts }) {
  return (
    <ul className="meine-liste liste-schlicht">
      {posts.map((p) => (
        <li key={p.id} className="karte karte--gerade meine-liste__eintrag">
          <div>
            <h2 className="karte__titel"><Link to={`/blog/${encodeURIComponent(p.slug)}`}>{p.title}</Link></h2>
            <p className="karte__meta">
              <span className={`tag ${p.published ? '' : 'tag--rot'}`}>{p.published ? 'Veröffentlicht' : 'Entwurf'}</span>{' '}
              <Datum wert={p.updatedAt || p.createdAt} />
            </p>
          </div>
          <Link className="btn btn--sekundaer" to={`/editor/${p.id}`}>Bearbeiten<span className="sr-only">: {p.title}</span></Link>
        </li>
      ))}
    </ul>
  );
}

export default function MeineBeitraege() {
  useTitel('Meine Beiträge');
  const { nutzer } = useAuth();
  const l = useLaden(() => (nutzer ? api.meinePosts() : Promise.resolve(undefined)), [nutzer?.id]);

  if (nutzer === undefined) return <div className="container abschnitt"><Laden /></div>;
  if (nutzer === null) {
    return (
      <div className="container--text abschnitt seite">
        <Leer titel="Bitte melde Dich an"><p>Deine Beiträge siehst Du erst, wenn Du angemeldet bist.</p><Link className="btn" to="/login?weiter=/meine-beitraege">Zum Login</Link></Leer>
      </div>
    );
  }
  return (
    <div className="container abschnitt seite">
      <div className="seite__kopf">
        <h1 className="graffiti">Meine Beiträge</h1>
        <Link className="btn" to="/editor">Neuer Beitrag</Link>
      </div>
      {l.laedt && !l.daten ? <Laden text="Deine Beiträge werden geladen …" />
        : l.fehler ? <FehlerBox fehler={l.fehler} erneut={l.neuLaden} />
        : !l.daten?.length ? <Leer titel="Noch nichts geschrieben"><p>Du hast noch keinen Beitrag. Fang einfach an, ein Entwurf tut niemandem weh.</p><Link className="btn" to="/editor">Ersten Beitrag schreiben</Link></Leer>
        : <Beitragstabelle posts={l.daten} />}
    </div>
  );
}
