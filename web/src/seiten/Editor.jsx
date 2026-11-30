import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useModeration } from '../auth.jsx';
import { useLaden, useTitel } from '../hooks.js';
import { Link, setzeBlocker, useNavigate, useRoute, useUnsavedWarnung } from '../router.jsx';
import { FehlerBox, Laden, Leer, Meldung } from '../components.jsx';
import { Markdown } from '../markdown.jsx';
import { einfuegen, linkEinfuegen, pruefeBild, umschliessen, zeilenPraefix } from '../lib/editor.js';
import { MAX_TAGS, tagsAlsText, tagsAusText } from '../lib/format.js';
import { bearbeitenLink, holeName, holeToken, merkeName, merkeToken } from '../lib/token.js';

const LEER = { authorName: '', title: '', body: '', tagsText: '', coverImage: '' };

function alsFormular(post) {
  return post ? { authorName: post.author || '', title: post.title, body: post.body, tagsText: tagsAlsText(post.tags), coverImage: post.coverImage || '' } : LEER;
}

/** Was vor dem Veröffentlichen gesagt werden muss: sofort sichtbar, was nicht erlaubt ist. */
export function Schreibhinweis() {
  return (
    <div className="meldung meldung--info hinweis-box">
      <p><strong>Bevor Du losschreibst:</strong> Dein Beitrag ist sofort für alle im WLAN sichtbar, auch für Gäste. Ein Konto brauchst Du dafür nicht.</p>
      <p>Bei uns darf fast alles stehen, nur zwei Dinge nicht: Hass gegen Menschen und Nazipropaganda. Solche Beiträge löscht die Moderation ohne lange Diskussion.</p>
    </div>
  );
}

export function EditorFormular({ start = LEER, beiSpeichern, istNeu = true, postId, token = '', abbrechenZiel = '/blog' }) {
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

  const speichern = async (e) => {
    e?.preventDefault();
    if (!f.authorName.trim()) { setFehler('Bitte sag uns, wie Du heißt. Ein Spitzname reicht.'); document.getElementById('ed-name')?.focus(); return; }
    if (!f.title.trim()) { setFehler('Bitte gib einen Titel ein.'); document.getElementById('ed-titel')?.focus(); return; }
    if (!f.body.trim()) { setFehler('Der Text ist noch leer.'); feld.current?.focus(); return; }
    setSendet(true); setFehler(''); setHinweis('');
    try {
      const daten = { authorName: f.authorName.trim(), title: f.title.trim(), body: f.body, tags, coverImage: f.coverImage || null };
      const post = istNeu ? await api.postAnlegen(daten) : await api.postAendern(postId, daten, token);
      merkeName(daten.authorName);
      setOriginal(f);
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
        <label htmlFor="ed-name">Dein Name</label>
        <input id="ed-name" value={f.authorName} maxLength={40} autoComplete="nickname" onChange={(e) => setze('authorName', e.target.value)} required aria-describedby="ed-name-hilfe" />
        <p id="ed-name-hilfe" className="formular-feld__hilfe">So steht es unter dem Beitrag. Ein Spitzname reicht.</p>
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
            {f.title && <h2>{f.title}</h2>}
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

      <div className="zeile editor__aktionen">
        <button className="btn" type="submit" disabled={sendet || laedtHoch}>{sendet ? 'Speichert …' : istNeu ? 'Veröffentlichen' : 'Speichern'}</button>
        <Link className="btn btn--sekundaer" to={abbrechenZiel}>Abbrechen</Link>
      </div>
    </form>
  );
}

export default function Editor() {
  const { params } = useRoute();
  const navigate = useNavigate();
  const { admin, laedt: moderationLaedt } = useModeration();
  const slug = params.slug;
  const istNeu = slug === undefined;
  const [fertig, setFertig] = useState(null); // nur wenn der Browser den Token nicht merken kann
  useTitel(istNeu ? 'Neuer Beitrag' : 'Beitrag bearbeiten');

  const l = useLaden(async () => (istNeu ? null : api.post(slug)), [slug]);
  const umleitung = l.daten?.redirectTo;
  useEffect(() => {
    if (umleitung) navigate(`/editor/${encodeURIComponent(umleitung)}`, { ersetzen: true });
  }, [umleitung, navigate]);

  const post = l.daten && !l.daten.redirectTo ? l.daten : null;
  const token = post ? holeToken(post.id) : '';

  const gespeichert = (neu) => {
    if (!istNeu) { navigate(`/blog/${encodeURIComponent(neu.slug)}`); return; }
    if (merkeToken(neu.id, neu.editToken)) { navigate(`/blog/${encodeURIComponent(neu.slug)}`); return; }
    setFertig({ slug: neu.slug, link: bearbeitenLink(neu.slug, neu.editToken, window.location.origin) });
  };

  if (fertig) {
    return (
      <div className="container--text abschnitt seite">
        <h1 className="graffiti">Veröffentlicht</h1>
        <Meldung>Dein Beitrag ist online. Dein Browser kann sich den Bearbeitungslink nicht merken.</Meldung>
        <p>Heb diesen Link gut auf, nur damit kannst Du den Beitrag später ändern oder löschen. Gib ihn niemandem weiter:</p>
        <p className="bearbeitungslink"><code>{fertig.link}</code></p>
        <p className="mehr"><Link className="btn" to={`/blog/${encodeURIComponent(fertig.slug)}`}>Zum Beitrag</Link></p>
      </div>
    );
  }
  if (!istNeu && (moderationLaedt || (l.laedt && !l.daten) || umleitung)) return <div className="container abschnitt"><Laden text="Beitrag wird geladen …" /></div>;
  if (!istNeu && l.fehler) return <div className="container abschnitt seite"><FehlerBox fehler={l.fehler} erneut={l.neuLaden} /></div>;
  if (!istNeu && !token && !admin) {
    return (
      <div className="container--text abschnitt seite">
        <Leer titel="Hier kannst Du nichts ändern">
          <p>Ändern und Löschen geht nur in dem Browser, in dem Du den Beitrag geschrieben hast, oder mit Deinem Bearbeitungslink. Sonst kann die Moderation helfen.</p>
          <Link className="btn" to={`/blog/${encodeURIComponent(slug)}`}>Zum Beitrag</Link>
        </Leer>
      </div>
    );
  }
  const start = istNeu ? { ...LEER, authorName: holeName() } : alsFormular(post);
  return (
    <div className="container abschnitt seite">
      <h1 className="graffiti">{istNeu ? 'Neuer Beitrag' : 'Beitrag bearbeiten'}</h1>
      <Schreibhinweis />
      <EditorFormular key={slug || 'neu'} istNeu={istNeu} postId={post?.id} token={token} start={start}
        abbrechenZiel={istNeu ? '/blog' : `/blog/${encodeURIComponent(slug)}`} beiSpeichern={gespeichert} />
    </div>
  );
}
