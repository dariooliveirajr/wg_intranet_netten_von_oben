// Vorschläge: Liste wie bei Issues, mit Reitern (offen/geschlossen), Sortierung und Abstimmen (ADR 0011).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLaden, useTitel } from '../hooks.js';
import { Link, useNavigate, useRoute } from '../router.jsx';
import { baueQuery } from '../lib/routes.js';
import { seitenAnzahl } from '../lib/format.js';
import { Datum, FehlerBox, Laden, Leer, Meldung } from '../components.jsx';
import { useNurLesen } from '../modus.jsx';
import { anzahl, t } from '../lib/i18n.js';

export const STATUS_TEXT = { offen: 'Offen', geplant: 'Geplant', erledigt: 'Erledigt', abgelehnt: 'Abgelehnt' };
export const REITER = [['offen', 'Offen'], ['geschlossen', 'Geschlossen'], ['alle', 'Alle']];
export const SORTIERUNG = [['beliebt', 'Meiste Stimmen'], ['neu', 'Neueste'], ['diskutiert', 'Meiste Kommentare']];

export function StatusMarke({ status }) {
  return <span className={`status status--${status}`}>{STATUS_TEXT[status] ? t(STATUS_TEXT[status]) : status}</span>;
}

/**
 * Hochstimmen-Knopf. Zeigt die Stimmen, wechselt per Klick zwischen „dafür“ und „zurücknehmen“.
 * Ändert die Anzeige sofort und nimmt sie zurück, wenn der Server ablehnt.
 */
export function StimmKnopf({ vorschlag, gross = false }) {
  if (useNurLesen()) {
    const n = vorschlag.votes;
    return (
      <div className={`stimme${gross ? ' stimme--gross' : ''}`}>
        <p className="stimme__knopf stimme__knopf--anzeige" aria-label={anzahl(n, '{n} Stimme', '{n} Stimmen')} title={t('Abstimmen geht nur bei uns im WLAN')}>
          <span className="stimme__pfeil" aria-hidden="true">▲</span>
          <span className="stimme__zahl" aria-hidden="true">{n}</span>
        </p>
      </div>
    );
  }
  return <StimmKnopfLive vorschlag={vorschlag} gross={gross} />;
}

function StimmKnopfLive({ vorschlag, gross }) {
  const [stand, setStand] = useState({ votes: vorschlag.votes, voted: vorschlag.voted });
  const [sendet, setSendet] = useState(false);
  const [fehler, setFehler] = useState('');
  useEffect(() => setStand({ votes: vorschlag.votes, voted: vorschlag.voted }), [vorschlag.votes, vorschlag.voted]);

  const umschalten = async () => {
    const vorher = stand;
    const dafuer = !stand.voted;
    setStand({ votes: stand.votes + (dafuer ? 1 : -1), voted: dafuer });
    setSendet(true); setFehler('');
    try {
      const r = await api.abstimmen(vorschlag.id, dafuer);
      setStand({ votes: r.votes, voted: r.voted });
    } catch (e) {
      setStand(vorher);
      setFehler(e.message);
    }
    setSendet(false);
  };
  const stimmen = anzahl(stand.votes, '{n} Stimme', '{n} Stimmen');
  const label = stand.voted
    ? t('Stimme für „{titel}“ zurücknehmen ({stimmen})', { titel: vorschlag.title, stimmen })
    : t('Für „{titel}“ stimmen ({stimmen})', { titel: vorschlag.title, stimmen });
  return (
    <div className={`stimme${gross ? ' stimme--gross' : ''}`}>
      <button type="button" className="stimme__knopf" aria-pressed={stand.voted} aria-label={label} title={stand.voted ? t('Stimme zurücknehmen') : t('Dafür stimmen')}
        disabled={sendet} onClick={umschalten}>
        <span className="stimme__pfeil" aria-hidden="true">▲</span>
        <span className="stimme__zahl" aria-hidden="true">{stand.votes}</span>
      </button>
      {fehler && <Meldung art="fehler">{fehler}</Meldung>}
    </div>
  );
}

export function VorschlagZeile({ vorschlag }) {
  const v = vorschlag;
  return (
    <li className="vorschlag-zeile">
      <StimmKnopf vorschlag={v} />
      <div className="vorschlag-zeile__inhalt">
        <h2 className="vorschlag-zeile__titel">
          <Link to={`/vorschlaege/${v.id}`}>{v.title}</Link>
        </h2>
        <p className="karte__meta">
          <StatusMarke status={v.status} /> #{v.id} · {t('von {name}', { name: v.author })} · <Datum wert={v.createdAt} />
        </p>
      </div>
      <Link className="vorschlag-zeile__kommentare" to={`/vorschlaege/${v.id}#diskussion`}
        aria-label={t('{anzahl} zu „{titel}“', { anzahl: anzahl(v.commentCount, '{n} Kommentar', '{n} Kommentare'), titel: v.title })}>
        <span aria-hidden="true">💬 {v.commentCount}</span>
      </Link>
    </li>
  );
}

export function VorschlagListe({ daten, fehler, laedt, erneut, filter }) {
  const nurLesen = useNurLesen();
  if (laedt && !daten) return <Laden text={t('Vorschläge werden geladen …')} />;
  if (fehler) return <FehlerBox fehler={fehler} erneut={erneut} />;
  const gesamt = seitenAnzahl(daten.total, daten.pageSize);
  const href = (o) => `/vorschlaege${baueQuery({ ...filter, ...o })}`;
  return (
    <>
      <nav className="reiter" aria-label={t('Status der Vorschläge')}>
        {REITER.map(([wert, text]) => (
          <Link key={wert} className="reiter__link" to={href({ zustand: wert === 'offen' ? '' : wert, page: '' })}
            {...(daten.zustand === wert ? { 'aria-current': 'page' } : {})}>
            {t(text)} <span className="reiter__zahl">{daten.counts[wert]}</span>
          </Link>
        ))}
      </nav>
      {!daten.suggestions.length ? (
        <Leer titel={filter.q ? t('Nichts gefunden') : daten.zustand === 'geschlossen' ? t('Noch nichts erledigt') : t('Noch keine Vorschläge')}>
          <p>{filter.q ? t('Zu dieser Suche gibt es keine Vorschläge.') : t('Hast Du eine Idee für die WG oder das Intranet? Schlag sie vor, die anderen können abstimmen und mitdiskutieren.')}</p>
          {!nurLesen && <Link className="btn" to="/vorschlaege/neu">{t('Vorschlag machen')}</Link>}
        </Leer>
      ) : (
        <ul className="vorschlag-liste liste-schlicht">
          {daten.suggestions.map((v) => <VorschlagZeile key={v.id} vorschlag={v} />)}
        </ul>
      )}
      {gesamt > 1 && (
        <nav className="paginierung" aria-label={t('Seiten')}>
          {daten.page > 1 ? <Link className="btn btn--sekundaer" to={href({ page: daten.page - 1 > 1 ? daten.page - 1 : '' })} rel="prev">{t('← Zurück')}</Link> : null}
          <span>{t('Seite {n} von {gesamt}', { n: daten.page, gesamt })}</span>
          {daten.page < gesamt ? <Link className="btn btn--sekundaer" to={href({ page: daten.page + 1 })} rel="next">{t('Weiter →')}</Link> : null}
        </nav>
      )}
    </>
  );
}

export default function Vorschlaege() {
  const { query } = useRoute();
  const navigate = useNavigate();
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const zustand = query.zustand || '';
  const sort = query.sort || '';
  const q = query.q || '';
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useTitel(t('Vorschläge'));
  const l = useLaden(() => api.vorschlaege({ page, zustand, sort, q }), [page, zustand, sort, q]);
  const filter = { zustand, sort, q };
  const nurLesen = useNurLesen();

  return (
    <div className="container abschnitt seite">
      <div className="seite__kopf">
        <h1 className="graffiti">{t('Vorschläge')}</h1>
        {!nurLesen && <Link className="btn" to="/vorschlaege/neu">{t('Vorschlag machen')}</Link>}
      </div>
      {nurLesen ? (
        <p className="seite__einleitung">
          {t('Was wir in der WG und im Intranet ändern wollen, sortiert nach Stimmen. Mitstimmen kannst Du nur bei uns im WLAN, also komm vorbei.')}
        </p>
      ) : (
        <p className="seite__einleitung">
          {t('Was soll sich in der WG oder im Intranet ändern? Stimm mit ▲ für die Ideen, die Dir wichtig sind. Was die meisten Stimmen hat, steht oben.')}
        </p>
      )}
      <form className="blog-filter" role="search" onSubmit={(e) => { e.preventDefault(); navigate(`/vorschlaege${baueQuery({ zustand, sort, q: text.trim() })}`); }}>
        <div className="formular-feld">
          <label htmlFor="vs-suche">{t('Vorschläge durchsuchen')}</label>
          <input id="vs-suche" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Titel oder Text …')} />
        </div>
        <div className="formular-feld formular-feld--schmal">
          <label htmlFor="vs-sort">{t('Sortieren')}</label>
          <select id="vs-sort" value={sort || 'beliebt'} onChange={(e) => navigate(`/vorschlaege${baueQuery({ zustand, q, sort: e.target.value === 'beliebt' ? '' : e.target.value })}`)}>
            {SORTIERUNG.map(([wert, text]) => <option key={wert} value={wert}>{t(text)}</option>)}
          </select>
        </div>
        <button className="btn" type="submit">{t('Suchen')}</button>
      </form>
      <VorschlagListe {...l} erneut={l.neuLaden} filter={filter} />
    </div>
  );
}
