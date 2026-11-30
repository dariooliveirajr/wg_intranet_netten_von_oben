import { useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLaden, useTitel } from '../hooks.js';
import { Link, setzeBlocker, useNavigate, useRoute, useUnsavedWarnung } from '../router.jsx';
import { FehlerBox, Laden, Leer, Meldung } from '../components.jsx';
import { Markdown } from '../markdown.jsx';
import { einfuegen, linkEinfuegen, pruefeBild, umschliessen, zeilenPraefix } from '../lib/editor.js';
import { MAX_TAGS, tagsAlsText, tagsAusText } from '../lib/format.js';

const LEER = { title: '', body: '', tagsText: '', coverImage: '', published: false };

function alsFormular(post) {
  return post ? { title: post.title, body: post.body, tagsText: tagsAlsText(post.tags), coverImage: post.coverImage || '', published: !!post.published } : LEER;
}

export function EditorFormular({ start = LEER, beiSpeichern, istNeu = true, postId }) {
  const [f, setF] = useState(start);
  const [original, setOriginal] = useState(start);
  const [fehler, setFehler] = useState('');
  const [hinweis, setHinweis] = useState('');
  const [sendet, setSendet] = useState(false);
  const [laedtHoch, setLaedtHoch] = useState(false);
  const feld = useRef(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(original);
  useUnsavedWarnung(dirty);
  const setze = (k, v) => setF((alt) => ({ ...alt, [k]: v }));
  const tags = tagsAusText(f.tagsText);

  const anwenden = (fn) => {
    const el = feld.current;
    const a = el ? el.selectionStart : f.body.length;
    const b = el ? el.selectionEnd : f.body.length;
    const r = fn(f.body, a, b);
    setze('body', r.text);
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(r.start, r.ende); } });
  };

  const bildHochladen = async (datei, alsCover) => {
    const problem = pruefeBild(datei);
    if (problem) { setFehler(problem); return; }
    setLaedtHoch(true); setFehler(''); setHinweis('');
    try {
      const { url } = await api.upload(datei);
      if (alsCover) { setze('coverImage', url); setHinweis('Cover-Bild hochgeladen.'); }
      else {
        const alt = datei.name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '');
        anwenden((t, a, b) => einfuegen(t, a, b, `![${alt || 'Bild'}](${url})`, true));
        setHinweis('Bild eingefügt. Beschreib es im Text in den eckigen Klammern.');
      }
    } catch (e) { setFehler(e.message); }
    setLaedtHoch(false);
  };

  const speichern = async (e, veroeffentlichen) => {
    e?.preventDefault();
    const published = veroeffentlichen ?? f.published;
    if (!f.title.trim()) { setFehler('Bitte gib einen Titel ein.'); document.getElementById('ed-titel')?.focus(); return; }
    if (!f.body.trim()) { setFehler('Der Text ist noch leer.'); feld.current?.focus(); return; }
    setSendet(true); setFehler(''); setHinweis('');
    try {
      const daten = { title: f.title.trim(), body: f.body, tags, coverImage: f.coverImage || null, published };
      const post = istNeu ? await api.postAnlegen(daten) : await api.postAendern(postId, daten);
      setOriginal({ ...f, published });
      setzeBlocker(null);
      beiSpeichern?.(post);
    } catch (err) { setFehler(err.message); }
    setSendet(false);
  };

  const knopf = (label, titel, onClick, extra) => (
    <button type="button" className="werkzeug" title={titel} aria-label={titel} onClick={onClick}>{extra || label}</button>
  );

  return (
    <form className="editor" onSubmit={(e) => speichern(e)} noValidate>
      <div className="editor__meldungen" aria-live="polite">
        {fehler && <Meldung art="fehler">{fehler}</Meldung>}
        {!fehler && hinweis && <Meldung>{hinweis}</Meldung>}
        {!fehler && !hinweis && dirty && <p className="editor__dirty">Ungespeicherte Änderungen</p>}
      </div>

      <div className="formular-feld">
        <label htmlFor="ed-titel">Titel</label>
        <input id="ed-titel" value={f.title} maxLength={120} onChange={(e) => setze('title', e.target.value)} required />
      </div>

      <div className="editor__spalten">
        <div className="editor__schreiben">
          <div className="formular-feld">
            <label htmlFor="ed-text">Text (Markdown)</label>
            <div className="werkzeugleiste" role="toolbar" aria-label="Textformatierung" aria-controls="ed-text">
              {knopf('F', 'Fett', () => anwenden((t, a, b) => umschliessen(t, a, b, '**', '**', 'fetter Text')), <strong>F</strong>)}
              {knopf('K', 'Kursiv', () => anwenden((t, a, b) => umschliessen(t, a, b, '*', '*', 'kursiver Text')), <em>K</em>)}
              {knopf('Link', 'Link einfügen', () => anwenden((t, a, b) => linkEinfuegen(t, a, b)))}
              {knopf('Überschrift', 'Überschrift', () => anwenden((t, a, b) => zeilenPraefix(t, a, b, '## ')))}
              {knopf('• Liste', 'Aufzählung', () => anwenden((t, a, b) => zeilenPraefix(t, a, b, '- ')))}
              {knopf('1. Liste', 'Nummerierte Liste', () => anwenden((t, a, b) => zeilenPraefix(t, a, b, '', true)))}
              {knopf('Zitat', 'Zitat', () => anwenden((t, a, b) => zeilenPraefix(t, a, b, '> ')))}
              <label className={`werkzeug werkzeug--datei${laedtHoch ? ' werkzeug--aus' : ''}`}>
                {laedtHoch ? 'Lädt hoch …' : 'Bild einfügen'}
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={laedtHoch}
                  onChange={(e) => { const d = e.target.files?.[0]; e.target.value = ''; if (d) bildHochladen(d, false); }} />
              </label>
            </div>
            <textarea id="ed-text" ref={feld} className="editor__text" value={f.body} rows={18} required
              onChange={(e) => setze('body', e.target.value)} aria-describedby="ed-text-hilfe" />
            <p id="ed-text-hilfe" className="formular-feld__hilfe">Mit # werden Überschriften, mit - Listen, mit **fett** und *kursiv* formatiert. HTML wird als Text angezeigt.</p>
          </div>
        </div>
        <section className="editor__vorschau" aria-labelledby="ed-vorschau">
          <h2 id="ed-vorschau" className="editor__vorschau-titel">Vorschau</h2>
          <div className="artikel">
            {f.coverImage && <img src={f.coverImage} alt="" />}
            {f.title && <h1>{f.title}</h1>}
            {f.body.trim() ? <Markdown text={f.body} /> : <p className="editor__leer">Hier erscheint, was Du schreibst.</p>}
          </div>
        </section>
      </div>

      <div className="editor__zusatz">
        <div className="formular-feld">
          <label htmlFor="ed-tags">Tags</label>
          <input id="ed-tags" value={f.tagsText} onChange={(e) => setze('tagsText', e.target.value)} placeholder="haushalt, kochen, politik" aria-describedby="ed-tags-hilfe" />
          <p id="ed-tags-hilfe" className="formular-feld__hilfe">Mit Komma trennen, höchstens {MAX_TAGS}.{tags.length > 0 && <> Erkannt: {tags.map((t) => `#${t}`).join(' ')}</>}</p>
        </div>
        <div className="formular-feld">
          <span className="formular-feld__label" id="ed-cover-label">Cover-Bild</span>
          {f.coverImage && (
            <div className="editor__cover">
              <img src={f.coverImage} alt="Vorschau des Cover-Bilds" />
              <button type="button" className="btn btn--sekundaer" onClick={() => setze('coverImage', '')}>Cover entfernen</button>
            </div>
          )}
          <label className="btn btn--sekundaer editor__datei" htmlFor="ed-cover">{f.coverImage ? 'Anderes Bild wählen' : 'Bild wählen'}</label>
          <input id="ed-cover" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-labelledby="ed-cover-label"
            onChange={(e) => { const d = e.target.files?.[0]; e.target.value = ''; if (d) bildHochladen(d, true); }} />
        </div>
      </div>

      <div className="schalter">
        <input id="ed-veroeffentlicht" type="checkbox" checked={f.published} onChange={(e) => setze('published', e.target.checked)} />
        <label htmlFor="ed-veroeffentlicht">Veröffentlicht <span className="schalter__hilfe">{f.published ? '(alle im WLAN können es lesen)' : '(Entwurf, nur Du siehst ihn)'}</span></label>
      </div>

      <div className="zeile editor__aktionen">
        <button className="btn" type="submit" disabled={sendet || laedtHoch}>{sendet ? 'Speichert …' : f.published ? 'Speichern' : 'Entwurf speichern'}</button>
        <Link className="btn btn--sekundaer" to="/meine-beitraege">Abbrechen</Link>
      </div>
    </form>
  );
}

export default function Editor() {
  const { params } = useRoute();
  const navigate = useNavigate();
  const { nutzer } = useAuth();
  const id = params.id;
  const istNeu = id === undefined;
  useTitel(istNeu ? 'Neuer Beitrag' : 'Beitrag bearbeiten');

  const l = useLaden(async () => {
    if (istNeu || !nutzer) return null;
    const meine = await api.meinePosts();
    const eintrag = meine.find((p) => String(p.id) === String(id));
    if (!eintrag) { const e = new Error('Diesen Beitrag findest Du nicht unter Deinen Beiträgen.'); e.status = 404; throw e; }
    return api.post(eintrag.slug);
  }, [id, nutzer?.id]);

  if (nutzer === undefined) return <div className="container abschnitt"><Laden /></div>;
  if (nutzer === null) {
    return (
      <div className="container--text abschnitt seite">
        <Leer titel="Bitte melde Dich an"><p>Zum Schreiben musst Du angemeldet sein.</p><Link className="btn" to={`/login?weiter=${encodeURIComponent(istNeu ? '/editor' : `/editor/${id}`)}`}>Zum Login</Link></Leer>
      </div>
    );
  }
  return (
    <div className="container abschnitt seite">
      <h1 className="graffiti">{istNeu ? 'Neuer Beitrag' : 'Beitrag bearbeiten'}</h1>
      {l.laedt && !istNeu ? <Laden text="Beitrag wird geladen …" />
        : l.fehler ? <FehlerBox fehler={l.fehler} erneut={l.neuLaden} />
        : (
          <EditorFormular key={id || 'neu'} istNeu={istNeu} postId={id} start={alsFormular(l.daten)}
            beiSpeichern={(post) => navigate(post.published ? `/blog/${encodeURIComponent(post.slug)}` : '/meine-beitraege')} />
        )}
    </div>
  );
}
