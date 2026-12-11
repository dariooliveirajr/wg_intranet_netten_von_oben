// Ein Vorschlag mit Abstimmung, Status und Diskussion; dazu das Formular für neue Vorschläge (ADR 0011).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useModeration } from '../auth.jsx';
import { useLaden, useTitel } from '../hooks.js';
import { Link, setzeBlocker, useNavigate, useRoute, useUnsavedWarnung } from '../router.jsx';
import { Datum, FehlerBox, Laden, Meldung } from '../components.jsx';
import { Markdown } from '../markdown.jsx';
import { holeName, holeToken, merkeName, merkeToken, vergissToken } from '../lib/token.js';
import { STATUS_TEXT, StatusMarke, StimmKnopf } from './Vorschlaege.jsx';
import NichtGefunden from './NichtGefunden.jsx';
import { useNurLesen } from '../modus.jsx';
import { KommVorbei } from '../nurlesen.jsx';
import { t } from '../lib/i18n.js';

export const tokenSchluessel = {
  vorschlag: (id) => `vorschlag:${id}`,
  kommentar: (id) => `kommentar:${id}`,
  beitragKommentar: (id) => `beitragskommentar:${id}`, // eigene Tabelle, eigene IDs
};

/** Formular für neue und bestehende Vorschläge. */
export function VorschlagFormular({ start, istNeu = true, beiSpeichern, beiAbbrechen, abbrechenZiel = '/vorschlaege' }) {
  const [f, setF] = useState(start);
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);
  const dirty = JSON.stringify(f) !== JSON.stringify(start);
  useUnsavedWarnung(dirty && !sendet);
  const setze = (k, v) => setF((alt) => ({ ...alt, [k]: v }));

  const speichern = async (e) => {
    e.preventDefault();
    if (!f.authorName.trim()) { setFehler(t('Bitte sag uns, wie Du heißt. Ein Spitzname reicht.')); document.getElementById('vs-name')?.focus(); return; }
    if (!f.title.trim()) { setFehler(t('Bitte gib Deinem Vorschlag einen Titel.')); document.getElementById('vs-titel')?.focus(); return; }
    setSendet(true); setFehler('');
    try {
      setzeBlocker(null);
      await beiSpeichern({ authorName: f.authorName.trim(), title: f.title.trim(), body: f.body });
      merkeName(f.authorName.trim());
    } catch (err) { setFehler(err.message); setSendet(false); }
  };

  return (
    <form className="vorschlag-formular" onSubmit={speichern} noValidate>
      <div aria-live="polite">{fehler && <Meldung art="fehler">{fehler}</Meldung>}</div>
      <div className="formular-feld">
        <label htmlFor="vs-name">{t('Dein Name')}</label>
        <input id="vs-name" value={f.authorName} maxLength={40} autoComplete="nickname" onChange={(e) => setze('authorName', e.target.value)} required />
      </div>
      <div className="formular-feld">
        <label htmlFor="vs-titel">{t('Titel')}</label>
        <input id="vs-titel" value={f.title} maxLength={120} onChange={(e) => setze('title', e.target.value)} required
          placeholder={t('z. B. Putzplan als App')} />
      </div>
      <div className="formular-feld">
        <label htmlFor="vs-text">{t('Beschreibung (Markdown, optional)')}</label>
        <textarea id="vs-text" value={f.body} rows={8} maxLength={20000} onChange={(e) => setze('body', e.target.value)} aria-describedby="vs-text-hilfe" />
        <p id="vs-text-hilfe" className="formular-feld__hilfe">{t('Was ist das Problem, was wäre besser? Mit **fett**, *kursiv* und - Listen formatieren.')}</p>
      </div>
      {f.body.trim() && (
        <details className="vorschlag-formular__vorschau">
          <summary>{t('Vorschau')}</summary>
          <div className="artikel"><Markdown text={f.body} ueberschriftVersatz={2} /></div>
        </details>
      )}
      <div className="zeile">
        <button className="btn" type="submit" disabled={sendet}>{sendet ? t('Speichert …') : istNeu ? t('Vorschlag einreichen') : t('Speichern')}</button>
        {beiAbbrechen
          ? <button type="button" className="btn btn--sekundaer" onClick={beiAbbrechen}>{t('Abbrechen')}</button>
          : <Link className="btn btn--sekundaer" to={abbrechenZiel}>{t('Abbrechen')}</Link>}
      </div>
    </form>
  );
}

export function VorschlagNeu() {
  const navigate = useNavigate();
  useTitel(t('Neuer Vorschlag'));
  const speichern = async (daten) => {
    const v = await api.vorschlagAnlegen(daten);
    merkeToken(tokenSchluessel.vorschlag(v.id), v.editToken);
    navigate(`/vorschlaege/${v.id}`);
  };
  return (
    <div className="container--text abschnitt seite">
      <p className="beitrag__zurueck"><Link to="/vorschlaege">{t('← Alle Vorschläge')}</Link></p>
      <h1 className="graffiti">{t('Neuer Vorschlag')}</h1>
      <div className="meldung meldung--info hinweis-box">
        <p>{t('Dein Vorschlag ist sofort für alle im WLAN sichtbar. Alle können dafür stimmen und mitdiskutieren. Ändern, den Status setzen und löschen kannst Du in diesem Browser oder die Moderation.')}</p>
      </div>
      <VorschlagFormular start={{ authorName: holeName(), title: '', body: '' }} beiSpeichern={speichern} />
    </div>
  );
}

/** Ein Eintrag der Diskussion: Kommentar oder Statuswechsel. */
export function DiskussionsEintrag({ eintrag, darfLoeschen, beiLoeschen }) {
  if (eintrag.kind === 'status') {
    return (
      <li className="diskussion__ereignis">
        <span><strong>{eintrag.author}</strong> {t('hat den Status auf')} <StatusMarke status={eintrag.body} />{t(' gesetzt')} · <Datum wert={eintrag.createdAt} /></span>
        {darfLoeschen && <button type="button" className="text-knopf" onClick={beiLoeschen}>{t('Eintrag entfernen')}</button>}
      </li>
    );
  }
  return (
    <li className="kommentar" id={`kommentar-${eintrag.id}`}>
      <p className="kommentar__kopf">
        <strong>{eintrag.author}</strong> · <Datum wert={eintrag.createdAt} />
        {darfLoeschen && <button type="button" className="text-knopf kommentar__loeschen" onClick={beiLoeschen}>{t('Löschen')}</button>}
      </p>
      <div className="artikel kommentar__text"><Markdown text={eintrag.body} ueberschriftVersatz={2} /></div>
    </li>
  );
}

/** Kommentarformular für Vorschläge und Blogbeiträge: `senden(daten)` legt an, `schluessel(id)` ist der Speicherplatz des Tokens. */
export function KommentarFormular({ senden: anlegen, schluessel, beiNeu, titel = t('Mitdiskutieren') }) {
  const [name, setName] = useState(() => holeName());
  const [text, setText] = useState('');
  const [fehler, setFehler] = useState('');
  const [sendet, setSendet] = useState(false);
  const senden = async (e) => {
    e.preventDefault();
    if (!name.trim()) { setFehler(t('Bitte sag uns, wie Du heißt.')); document.getElementById('km-name')?.focus(); return; }
    if (!text.trim()) { setFehler(t('Der Kommentar ist noch leer.')); document.getElementById('km-text')?.focus(); return; }
    setSendet(true); setFehler('');
    try {
      const k = await anlegen({ authorName: name.trim(), body: text });
      merkeToken(schluessel(k.id), k.editToken);
      merkeName(name.trim());
      setText('');
      beiNeu(k);
    } catch (err) { setFehler(err.message); }
    setSendet(false);
  };
  return (
    <form className="kommentar-formular karte karte--gerade" onSubmit={senden} noValidate aria-labelledby="km-titel">
      <h3 id="km-titel" className="karte__titel">{titel}</h3>
      <div aria-live="polite">{fehler && <Meldung art="fehler">{fehler}</Meldung>}</div>
      <div className="formular-feld">
        <label htmlFor="km-name">{t('Dein Name')}</label>
        <input id="km-name" value={name} maxLength={40} autoComplete="nickname" onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="formular-feld">
        <label htmlFor="km-text">{t('Kommentar')}</label>
        <textarea id="km-text" value={text} rows={4} maxLength={5000} onChange={(e) => setText(e.target.value)} required />
      </div>
      <button className="btn" type="submit" disabled={sendet}>{sendet ? t('Sendet …') : t('Kommentieren')}</button>
    </form>
  );
}

export function VorschlagAnsicht({ vorschlag, darfAendern, admin = false, kommentarTokens = {}, aktionen, beiKommentarLoeschen }) {
  const v = vorschlag;
  const kommentare = v.comments.filter((c) => c.kind === 'kommentar').length;
  return (
    <article className="vorschlag">
      <header className="beitrag__kopf">
        <p className="beitrag__zurueck"><Link to="/vorschlaege">{t('← Alle Vorschläge')}</Link></p>
        <h1 className="beitrag__titel">{v.title} <span className="vorschlag__nr">#{v.id}</span></h1>
        <p className="beitrag__meta">
          <StatusMarke status={v.status} /> · {t('Vorgeschlagen von')} <strong>{v.author}</strong> {t('am')} <Datum wert={v.createdAt} />
          {v.updatedAt && v.updatedAt !== v.createdAt && <> · {t('zuletzt geändert am')} <Datum wert={v.updatedAt} /></>}
        </p>
      </header>
      <div className="vorschlag__haupt">
        <StimmKnopf vorschlag={v} gross />
        <div className="artikel vorschlag__text">
          {v.body.trim() ? <Markdown text={v.body} ueberschriftVersatz={1} /> : <p className="editor__leer">{t('Keine Beschreibung.')}</p>}
        </div>
      </div>
      {darfAendern && aktionen}
      <section className="diskussion" id="diskussion" aria-labelledby="h-diskussion">
        <h2 id="h-diskussion" className="diskussion__titel">{t('Diskussion')} <span className="reiter__zahl">{kommentare}</span></h2>
        {v.comments.length === 0
          ? <p>{t('Noch keine Kommentare. Was meinst Du dazu?')}</p>
          : (
            <ol className="diskussion__liste liste-schlicht">
              {v.comments.map((c) => (
                <DiskussionsEintrag key={c.id} eintrag={c}
                  darfLoeschen={admin || (c.kind === 'kommentar' && !!kommentarTokens[c.id])}
                  beiLoeschen={() => beiKommentarLoeschen?.(c)} />
              ))}
            </ol>
          )}
      </section>
    </article>
  );
}

/** Bearbeiten, Status setzen und Löschen für Autor:in und Moderation. */
export function VorschlagAktionen({ vorschlag, beiBearbeiten, beiStatus, beiLoeschen, fehler, beschaeftigt }) {
  const [status, setStatus] = useState(vorschlag.status);
  const [frage, setFrage] = useState(false);
  useEffect(() => setStatus(vorschlag.status), [vorschlag.status]);
  return (
    <div className="beitrag__aktionen vorschlag__aktionen">
      <button type="button" className="btn" onClick={beiBearbeiten}>{t('Bearbeiten')}</button>
      <form className="zeile vorschlag__status" onSubmit={(e) => { e.preventDefault(); beiStatus(status); }}>
        <label htmlFor="vs-status">Status</label>
        <select id="vs-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          {Object.entries(STATUS_TEXT).map(([wert, text]) => <option key={wert} value={wert}>{t(text)}</option>)}
        </select>
        <button type="submit" className="btn btn--sekundaer" disabled={beschaeftigt || status === vorschlag.status}>{t('Status setzen')}</button>
      </form>
      {!frage && <button type="button" className="btn btn--gefahr" onClick={() => setFrage(true)}>{t('Löschen')}</button>}
      {frage && (
        <div className="bestaetigung" role="alertdialog" aria-labelledby="vs-loesch-frage">
          <p id="vs-loesch-frage"><strong>{t('Vorschlag wirklich löschen?')}</strong> {t('Stimmen und Diskussion gehen mit verloren.')}</p>
          <button type="button" className="btn btn--gefahr" disabled={beschaeftigt} onClick={beiLoeschen}>{t('Ja, löschen')}</button>
          <button type="button" className="btn btn--sekundaer" onClick={() => setFrage(false)}>{t('Abbrechen')}</button>
        </div>
      )}
      {fehler && <Meldung art="fehler">{fehler}</Meldung>}
    </div>
  );
}

export default function Vorschlag() {
  const { params } = useRoute();
  const navigate = useNavigate();
  const { admin } = useModeration();
  const nurLesen = useNurLesen();
  const l = useLaden(() => api.vorschlag(params.id), [params.id]);
  const [v, setV] = useState(null);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [fehler, setFehler] = useState('');
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [token, setToken] = useState('');
  const [kommentarTokens, setKommentarTokens] = useState({});
  useEffect(() => { if (l.daten) setV(l.daten); }, [l.daten]);
  useTitel(v?.title || t('Vorschlag'));

  const id = v?.id;
  useEffect(() => { if (id !== undefined && !nurLesen) setToken(holeToken(tokenSchluessel.vorschlag(id))); }, [id, nurLesen]);
  const kommentarIds = v ? v.comments.map((c) => c.id).join(',') : '';
  useEffect(() => {
    if (!kommentarIds || nurLesen) return;
    const t = {};
    for (const kid of kommentarIds.split(',')) { if (holeToken(tokenSchluessel.kommentar(kid))) t[kid] = true; }
    setKommentarTokens(t);
  }, [kommentarIds, nurLesen]);
  // Sprung zur Diskussion, sobald sie gerendert ist (Link aus der Liste).
  useEffect(() => {
    if (id !== undefined && window.location.hash === '#diskussion') document.getElementById('diskussion')?.scrollIntoView();
  }, [id]);

  if (l.fehler?.status === 404) return <NichtGefunden text={t('Diesen Vorschlag gibt es nicht, oder er wurde gelöscht.')} />;
  if (l.fehler) return <div className="container abschnitt"><FehlerBox fehler={l.fehler} erneut={l.neuLaden} /></div>;
  if (!v) return <div className="container abschnitt"><Laden text={t('Vorschlag wird geladen …')} /></div>;

  const ausfuehren = async (fn) => {
    setBeschaeftigt(true); setFehler('');
    try { await fn(); } catch (e) { setFehler(e.message); }
    setBeschaeftigt(false);
  };
  const kommentarLoeschen = (c) => ausfuehren(async () => {
    await api.kommentarLoeschen(v.id, c.id, holeToken(tokenSchluessel.kommentar(c.id)));
    vergissToken(tokenSchluessel.kommentar(c.id));
    setV((alt) => ({ ...alt, comments: alt.comments.filter((x) => x.id !== c.id), commentCount: alt.commentCount - (c.kind === 'kommentar' ? 1 : 0) }));
  });

  if (bearbeiten) {
    return (
      <div className="container--text abschnitt seite">
        <h1 className="graffiti">{t('Vorschlag bearbeiten')}</h1>
        <VorschlagFormular istNeu={false} start={{ authorName: v.author, title: v.title, body: v.body }}
          beiAbbrechen={() => setBearbeiten(false)}
          beiSpeichern={async (daten) => { setV(await api.vorschlagAendern(v.id, daten, token)); setBearbeiten(false); }} />
      </div>
    );
  }

  const aktionen = (
    <VorschlagAktionen vorschlag={v} fehler={fehler} beschaeftigt={beschaeftigt}
      beiBearbeiten={() => setBearbeiten(true)}
      beiStatus={(status) => ausfuehren(async () => setV(await api.vorschlagStatus(v.id, status, token)))}
      beiLoeschen={() => ausfuehren(async () => {
        await api.vorschlagLoeschen(v.id, token);
        vergissToken(tokenSchluessel.vorschlag(v.id));
        navigate('/vorschlaege');
      })} />
  );
  return (
    <div className="container--text abschnitt seite">
      <VorschlagAnsicht vorschlag={v} darfAendern={!nurLesen && (!!token || admin)} admin={admin && !nurLesen} kommentarTokens={kommentarTokens}
        aktionen={aktionen} beiKommentarLoeschen={kommentarLoeschen} />
      {!(token || admin) && fehler && <Meldung art="fehler">{fehler}</Meldung>}
      {nurLesen ? <KommVorbei ebene={3} titel={t('Mitdiskutieren? Komm vorbei!')} /> : (
        <KommentarFormular senden={(d) => api.kommentieren(v.id, d)} schluessel={tokenSchluessel.kommentar} beiNeu={(k) => {
          setKommentarTokens((t) => ({ ...t, [k.id]: true }));
          setV((alt) => ({ ...alt, comments: [...alt.comments, k], commentCount: alt.commentCount + 1 }));
        }} />
      )}
    </div>
  );
}
