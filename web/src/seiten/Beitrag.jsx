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
import { KommVorbei } from '../nurlesen.jsx';
import { DiskussionsEintrag, KommentarFormular, tokenSchluessel } from './Vorschlag.jsx';
import { t } from '../lib/i18n.js';

export function BeitragAnsicht({ post, darfAendern, ausModeration = false, bearbeitungslink = '', beiLoeschen, loeschFehler, loescht }) {
  const [frage, setFrage] = useState(false);
  return (
    <article className="beitrag">
      <header className="beitrag__kopf">
        <p className="beitrag__zurueck"><Link to="/blog">{t('← Zurück zum Blog')}</Link></p>
        <h1 className="beitrag__titel">{post.title}</h1>
        <p className="beitrag__meta">
          {post.author ? <>{t('Von')} <strong>{post.author}</strong> · </> : null}
          <Datum wert={post.createdAt} />
          {post.updatedAt && post.updatedAt !== post.createdAt && <> · {t('bearbeitet am')} <Datum wert={post.updatedAt} /></>}
        </p>
        <Tags tags={post.tags} />
      </header>
      {post.coverImage && <img className="beitrag__cover" src={post.coverImage} alt="" />}
      <div className="artikel"><Markdown text={post.body} /></div>
      {darfAendern && (
        <div className="beitrag__aktionen">
          <Link className="btn" to={`/editor/${encodeURIComponent(post.slug)}`}>{t('Bearbeiten')}</Link>
          {!frage && <button type="button" className="btn btn--gefahr" onClick={() => setFrage(true)}>{t('Löschen')}</button>}
          {ausModeration && <span className="tag">Moderation</span>}
          {frage && (
            <div className="bestaetigung" role="alertdialog" aria-labelledby="loesch-frage">
              <p id="loesch-frage"><strong>{t('Beitrag wirklich löschen?')}</strong> {t('Das lässt sich nicht rückgängig machen.')}</p>
              <button type="button" className="btn btn--gefahr" disabled={loescht} onClick={beiLoeschen}>{loescht ? t('Löscht …') : t('Ja, löschen')}</button>
              <button type="button" className="btn btn--sekundaer" onClick={() => setFrage(false)}>{t('Abbrechen')}</button>
            </div>
          )}
          {loeschFehler && <Meldung art="fehler">{loeschFehler}</Meldung>}
        </div>
      )}
      {bearbeitungslink && (
        <details className="bearbeitungslink">
          <summary>{t('Bearbeitungslink für ein anderes Gerät')}</summary>
          <p>{t('Mit diesem Link kannst Du den Beitrag auch in einem anderen Browser ändern oder löschen. Gib ihn nicht weiter, wer ihn hat, darf alles damit.')}</p>
          <code>{bearbeitungslink}</code>
        </details>
      )}
    </article>
  );
}

/** Kommentare unter einem Beitrag (ADR 0014): Liste, Löschen für Verfasser:in und Moderation, Formular. */
export function BeitragKommentare({ post, admin = false, nurLesen = false }) {
  const [kommentare, setKommentare] = useState(post.comments || []);
  const [tokens, setTokens] = useState({});
  const [fehler, setFehler] = useState('');
  const ids = kommentare.map((c) => c.id).join(',');
  useEffect(() => {
    if (!ids || nurLesen) return;
    const t = {};
    for (const kid of ids.split(',')) { if (holeToken(tokenSchluessel.beitragKommentar(kid))) t[kid] = true; }
    setTokens(t);
  }, [ids, nurLesen]);
  const loeschen = async (c) => {
    setFehler('');
    try {
      await api.beitragKommentarLoeschen(post.id, c.id, holeToken(tokenSchluessel.beitragKommentar(c.id)));
      vergissToken(tokenSchluessel.beitragKommentar(c.id));
      setKommentare((alt) => alt.filter((x) => x.id !== c.id));
    } catch (e) { setFehler(e.message); }
  };
  return (
    <section className="diskussion" id="kommentare" aria-labelledby="h-kommentare">
      <h2 id="h-kommentare" className="diskussion__titel">{t('Kommentare')} <span className="reiter__zahl">{kommentare.length}</span></h2>
      {fehler && <Meldung art="fehler">{fehler}</Meldung>}
      {kommentare.length === 0
        ? <p>{t('Noch keine Kommentare.')}{nurLesen ? '' : ` ${t('Schreib den ersten!')}`}</p>
        : (
          <ol className="diskussion__liste liste-schlicht">
            {kommentare.map((c) => (
              <DiskussionsEintrag key={c.id} eintrag={c} darfLoeschen={!nurLesen && (admin || !!tokens[c.id])} beiLoeschen={() => loeschen(c)} />
            ))}
          </ol>
        )}
      {nurLesen ? <KommVorbei ebene={3} titel={t('Mitreden? Komm vorbei!')} /> : (
        <KommentarFormular titel={t('Kommentar schreiben')} senden={(d) => api.beitragKommentieren(post.id, d)}
          schluessel={tokenSchluessel.beitragKommentar}
          beiNeu={(k) => { setTokens((t) => ({ ...t, [k.id]: true })); setKommentare((alt) => [...alt, k]); }} />
      )}
    </section>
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
  useTitel(post?.title || t('Beitrag'));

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

  if (umleitung || (l.laedt && !l.daten)) return <div className="container abschnitt"><Laden text={t('Beitrag wird geladen …')} /></div>;
  if (l.fehler?.status === 404) return <NichtGefunden text={t('Diesen Beitrag gibt es nicht, oder er wurde gelöscht.')} />;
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
      <BeitragKommentare key={post.id} post={post} admin={admin} nurLesen={nurLesen} />
    </div>
  );
}
