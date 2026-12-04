import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLaden, useTitel } from '../hooks.js';
import { Link, useNavigate, useRoute } from '../router.jsx';
import { baueQuery } from '../lib/routes.js';
import { seitenAnzahl } from '../lib/format.js';
import { FehlerBox, Laden, Leer, Paginierung, PostKarte } from '../components.jsx';
import { useNurLesen } from '../modus.jsx';

export function Suchformular({ q, tag, beiSuche }) {
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  return (
    <form className="blog-filter" role="search" onSubmit={(e) => { e.preventDefault(); beiSuche(text.trim()); }}>
      <div className="formular-feld">
        <label htmlFor="suche">Suche im Blog</label>
        <input id="suche" type="search" name="q" value={text} onChange={(e) => setText(e.target.value)} placeholder="Titel oder Text …" />
      </div>
      <button className="btn" type="submit">Suchen</button>
      {tag && (
        <p className="blog-filter__aktiv">
          Gefiltert nach <span className="tag">#{tag}</span>{' '}
          <Link to={`/blog${baueQuery({ q })}`}>Filter entfernen</Link>
        </p>
      )}
    </form>
  );
}

export function BlogListe({ daten, fehler, laedt, erneut, seite, q, tag }) {
  const nurLesen = useNurLesen();
  if (laedt && !daten) return <Laden text="Beiträge werden geladen …" />;
  if (fehler) return <FehlerBox fehler={fehler} erneut={erneut} />;
  const gesamt = seitenAnzahl(daten.total, daten.pageSize);
  if (!daten.posts.length) {
    return (
      <Leer titel={q || tag ? 'Nichts gefunden' : 'Noch keine Beiträge'}>
        <p>{q || tag ? 'Zu dieser Suche gibt es keine Beiträge. Probier einen anderen Begriff.' : 'Hier ist es noch still. Schreib den ersten Beitrag!'}</p>
        {q || tag ? <Link className="btn btn--sekundaer" to="/blog">Alle Beiträge zeigen</Link> : !nurLesen && <Link className="btn" to="/editor">Beitrag schreiben</Link>}
      </Leer>
    );
  }
  return (
    <>
      <p className="blog-zaehler" role="status">{daten.total} {daten.total === 1 ? 'Beitrag' : 'Beiträge'}{q ? ` zu „${q}“` : ''}{tag ? ` mit #${tag}` : ''}</p>
      <div className="raster">{daten.posts.map((p) => <PostKarte key={p.id} post={p} ebene={2} />)}</div>
      <Paginierung seite={seite} gesamt={gesamt} basis={{ q, tag }} />
    </>
  );
}

export default function Blog() {
  const { query } = useRoute();
  const navigate = useNavigate();
  const seite = Math.max(1, parseInt(query.page, 10) || 1);
  const q = query.q || '';
  const tag = query.tag || '';
  useTitel('Blog');
  const l = useLaden(() => api.posts({ page: seite, q, tag }), [seite, q, tag]);
  return (
    <div className="container abschnitt seite">
      <h1 className="graffiti">Blog</h1>
      <p className="seite__einleitung">Gedanken, Rezepte, Nachrichten und Quatsch von allen, die hier wohnen.</p>
      <Suchformular q={q} tag={tag} beiSuche={(neu) => navigate(`/blog${baueQuery({ q: neu, tag })}`)} />
      <BlogListe {...l} erneut={l.neuLaden} seite={seite} q={q} tag={tag} />
    </div>
  );
}
