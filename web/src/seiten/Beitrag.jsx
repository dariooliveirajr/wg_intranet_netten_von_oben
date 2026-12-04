import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useModeration } from '../auth.jsx';
import { useLaden, useTitel } from '../hooks.js';
import { Link, useNavigate, useRoute } from '../router.jsx';
import { Datum, FehlerBox, Laden, Meldung, Tags } from '../components.jsx';
import { Markdown } from '../markdown.jsx';
import { bearbeitenLink, holeToken, merkeToken, tokenAusHash, vergissToken } from '../lib/token.js';
import NichtGefunden from './NichtGefunden.jsx';
import { useNurLesen } from '../modus.jsx';

export function BeitragAnsicht({ post, darfAendern, ausModeration = false, bearbeitungslink = '', beiLoeschen, loeschFehler, loescht }) {
  const [frage, setFrage] = useState(false);
  return (
    <article className="beitrag">
      <header className="beitrag__kopf">
        <p className="beitrag__zurueck"><Link to="/blog">← Zurück zum Blog</Link></p>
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
      {darfAendern && (
        <div className="beitrag__aktionen">
          <Link className="btn" to={`/editor/${encodeURIComponent(post.slug)}`}>Bearbeiten</Link>
          {!frage && <button type="button" className="btn btn--gefahr" onClick={() => setFrage(true)}>Löschen</button>}
          {ausModeration && <span className="tag">Moderation</span>}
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
      {bearbeitungslink && (
        <details className="bearbeitungslink">
          <summary>Bearbeitungslink für ein anderes Gerät</summary>
          <p>Mit diesem Link kannst Du den Beitrag auch in einem anderen Browser ändern oder löschen. Gib ihn nicht weiter, wer ihn hat, darf alles damit.</p>
          <code>{bearbeitungslink}</code>
        </details>
      )}
    </article>
  );
}

export default function Beitrag() {
  const { params } = useRoute();
  const navigate = useNavigate();
  const { admin } = useModeration();
  const nurLesen = useNurLesen();
  const l = useLaden(() => api.post(params.slug), [params.slug]);
  const [token, setToken] = useState(() => '');
  const [loescht, setLoescht] = useState(false);
  const [loeschFehler, setLoeschFehler] = useState('');
  const post = l.daten && !l.daten.redirectTo ? l.daten : null;
  useTitel(post?.title || 'Beitrag');

  // Alter Slug: auf die neue Adresse umleiten und dabei den Bearbeiten-Fragmentteil behalten.
  const umleitung = l.daten?.redirectTo;
  useEffect(() => {
    if (umleitung) navigate(`/blog/${encodeURIComponent(umleitung)}${window.location.hash}`, { ersetzen: true });
  }, [umleitung, navigate]);

  // Token aus dem Bearbeitungslink übernehmen (und aus der Adresszeile entfernen) oder aus dem Speicher lesen.
  const id = post?.id;
  useEffect(() => {
    if (id === undefined || nurLesen) return;
    const ausLink = tokenAusHash(window.location.hash);
    if (ausLink) {
      merkeToken(id, ausLink);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setToken(ausLink);
    } else {
      setToken(holeToken(id));
    }
  }, [id, nurLesen]);

  if (umleitung || (l.laedt && !l.daten)) return <div className="container abschnitt"><Laden text="Beitrag wird geladen …" /></div>;
  if (l.fehler?.status === 404) return <NichtGefunden text="Diesen Beitrag gibt es nicht, oder er wurde gelöscht." />;
  if (l.fehler) return <div className="container abschnitt"><FehlerBox fehler={l.fehler} erneut={l.neuLaden} /></div>;

  const darfAendern = !nurLesen && (!!token || admin);
  const loeschen = async () => {
    setLoescht(true); setLoeschFehler('');
    try { await api.postLoeschen(post.id, token); vergissToken(post.id); navigate('/blog'); }
    catch (e) { setLoeschFehler(e.message); setLoescht(false); }
  };
  return (
    <div className="container--text abschnitt seite">
      <BeitragAnsicht
        post={post}
        darfAendern={darfAendern}
        ausModeration={admin && !token}
        bearbeitungslink={token && !nurLesen ? bearbeitenLink(post.slug, token, window.location.origin) : ''}
        beiLoeschen={loeschen}
        loeschFehler={loeschFehler}
        loescht={loescht}
      />
    </div>
  );
}
