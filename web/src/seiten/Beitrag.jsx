import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLaden, useTitel } from '../hooks.js';
import { Link, useNavigate, useRoute } from '../router.jsx';
import { Datum, FehlerBox, Laden, Meldung, Tags } from '../components.jsx';
import { Markdown } from '../markdown.jsx';
import NichtGefunden from './NichtGefunden.jsx';

export function BeitragAnsicht({ post, eigener, beiLoeschen, loeschFehler, loescht }) {
  const [frage, setFrage] = useState(false);
  return (
    <article className="beitrag">
      <header className="beitrag__kopf">
        <p className="beitrag__zurueck"><Link to="/blog">← Zurück zum Blog</Link></p>
        {!post.published && <p><span className="tag tag--rot">Entwurf, nur für Dich sichtbar</span></p>}
        <h1 className="beitrag__titel">{post.title}</h1>
        <p className="beitrag__meta">
          {post.author ? <>Von <strong>{post.author}</strong> · </> : null}
          <Datum wert={post.createdAt} />
          {post.updatedAt && post.updatedAt !== post.createdAt && <> · bearbeitet am <Datum wert={post.updatedAt} /></>}
        </p>
        <Tags tags={post.tags} />
      </header>
      {post.coverImage && <img className="beitrag__cover" src={post.coverImage} alt="" />}
      <div className="artikel"><Markdown text={post.body} /></div>
      {eigener && (
        <div className="beitrag__aktionen">
          <Link className="btn" to={`/editor/${post.id}`}>Bearbeiten</Link>
          {!frage && <button type="button" className="btn btn--gefahr" onClick={() => setFrage(true)}>Löschen</button>}
          {frage && (
            <div className="bestaetigung" role="alertdialog" aria-labelledby="loesch-frage">
              <p id="loesch-frage"><strong>Beitrag wirklich löschen?</strong> Das lässt sich nicht rückgängig machen.</p>
              <button type="button" className="btn btn--gefahr" disabled={loescht} onClick={beiLoeschen}>{loescht ? 'Löscht …' : 'Ja, löschen'}</button>
              <button type="button" className="btn btn--sekundaer" onClick={() => setFrage(false)}>Abbrechen</button>
            </div>
          )}
          {loeschFehler && <Meldung art="fehler">{loeschFehler}</Meldung>}
        </div>
      )}
    </article>
  );
}

export default function Beitrag() {
  const { params } = useRoute();
  const navigate = useNavigate();
  const { nutzer } = useAuth();
  const l = useLaden(() => api.post(params.slug), [params.slug, nutzer?.id]);
  const [loescht, setLoescht] = useState(false);
  const [loeschFehler, setLoeschFehler] = useState('');
  useTitel(l.daten?.title || 'Beitrag');

  if (l.laedt && !l.daten) return <div className="container abschnitt"><Laden text="Beitrag wird geladen …" /></div>;
  if (l.fehler?.status === 404) return <NichtGefunden text="Diesen Beitrag gibt es nicht, oder er wurde gelöscht." />;
  if (l.fehler) return <div className="container abschnitt"><FehlerBox fehler={l.fehler} erneut={l.neuLaden} /></div>;

  const post = l.daten;
  const eigener = !!nutzer && nutzer.name === post.author;
  const loeschen = async () => {
    setLoescht(true); setLoeschFehler('');
    try { await api.postLoeschen(post.id); navigate('/meine-beitraege'); }
    catch (e) { setLoeschFehler(e.message); setLoescht(false); }
  };
  return (
    <div className="container--text abschnitt seite">
      <BeitragAnsicht post={post} eigener={eigener} beiLoeschen={loeschen} loeschFehler={loeschFehler} loescht={loescht} />
    </div>
  );
}
