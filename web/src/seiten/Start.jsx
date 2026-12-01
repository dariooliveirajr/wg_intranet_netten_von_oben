import { useEffect } from 'react';
import { api } from '../api.js';
import { useLaden, useTitel } from '../hooks.js';
import { Link } from '../router.jsx';
import { FehlerBox, Laden, Leer, PostKarte } from '../components.jsx';

export const HALTUNG = [
  {
    id: 'nazis', bild: '/stickers/kein-platz-fuer-nazis.svg', titel: 'Gegen Faschismus',
    text: 'Faschismus fängt nicht erst mit Gewalt an, sondern mit Sprüchen am Küchentisch, im Treppenhaus und im Netz. Wir widersprechen, laut und jedes Mal. In unserem Haus gibt es für Nazis, Rassismus und Antisemitismus keinen Platz.',
  },
  {
    id: 'krieg', bild: '/stickers/gegen-krieg.svg', titel: 'Gegen Krieg',
    text: 'Krieg trifft zuerst die, die ihn nicht angefangen haben. Wir stehen an der Seite der Menschen, die fliehen, desertieren und sich verweigern, und wir sagen Nein zu Aufrüstung und zu jedem Krieg, egal wer ihn führt.',
  },
  {
    id: 'polizei', bild: '/stickers/stoppt-polizeigewalt.svg', titel: 'Gegen Polizeigewalt',
    text: 'Polizeigewalt ist kein Einzelfall, sondern ein Strukturproblem, und Betroffene sind oft Menschen, die ohnehin schon diskriminiert werden. Wir wollen unabhängige Kontrolle, Aufklärung und Solidarität mit allen, die Gewalt erlebt haben.',
  },
  {
    id: 'queer', bild: '/stickers/queer-willkommen.svg', titel: 'Queer willkommen',
    text: 'Bei uns darf jede Person so leben, lieben und heißen, wie sie ist. Das gilt für Gäste genauso wie für die WG. Wer hier zu Besuch ist, bringt die eigene Geschichte mit und muss sie niemandem erklären.',
  },
  {
    id: 'alle', bild: '/stickers/alle-menschen-willkommen.svg', titel: 'Alle Menschen willkommen',
    text: 'Egal woher, egal mit welchem Pass, egal ob mit oder ohne Geld im Portemonnaie. Wir teilen Essen, Platz und Zeit, so gut es geht, und niemand soll bei uns das Gefühl haben, nicht dazuzugehören.',
  },
];

export function AppKachel({ app }) {
  const extern = /^https?:/i.test(app.url || '');
  return (
    <li className="karte app-karte">
      <p className="app-karte__icon" aria-hidden="true">{app.icon || '★'}</p>
      <h3 className="karte__titel">{app.name}</h3>
      <p>{app.description}</p>
      {extern
        ? <a className="btn btn--sekundaer" href={app.url} target="_blank" rel="noopener noreferrer">Öffnen<span className="sr-only">: {app.name}</span></a>
        : <Link className="btn btn--sekundaer" to={app.url}>Öffnen<span className="sr-only">: {app.name}</span></Link>}
    </li>
  );
}

export function Haltung() {
  return (
    <section className="abschnitt haltung" id="haltung" aria-labelledby="h-haltung">
      <div className="container">
        <h2 id="h-haltung" className="graffiti">Unsere Haltung</h2>
        <p className="haltung__einleitung">Wir sind keine Partei und kein Verein, nur eine WG. Aber neutral sind wir nicht. Das hier steht an unserer Wand und in unserem Kopf:</p>
        <ul className="haltung__liste liste-schlicht">
          {HALTUNG.map((h) => (
            <li key={h.id} className="haltung__eintrag">
              <img className="sticker-bild" src={h.bild} alt="" width="176" height="176" loading="lazy" />
              <div>
                <h3>{h.titel}</h3>
                <p>{h.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Willkommen() {
  return (
    <section className="hero" aria-labelledby="h-willkommen">
      <div className="container hero__inhalt hero__raster">
        <div className="hero__haupt">
          <h1 id="h-willkommen" className="hero__h1">
            <img className="hero__logo" src="/logo-transparent.svg" alt="Die Netten von Oben" width="544" height="340" />
          </h1>
          <p className="hero__text">
            Willkommen im Intranet der WG. Hier gibt es den Blog, unsere Apps und alles, was oben im Haus passiert.
            Schreib einen Beitrag, lies, was die anderen so treiben, und bring Deine Ideen mit.
          </p>
          <div className="zeile">
            <Link className="btn" to="/blog">Zum Blog</Link>
            <a className="btn btn--sekundaer" href="#apps">Alle Apps</a>
          </div>
        </div>
        <div className="hero__sticker" aria-hidden="true">
          <img className="sticker-bild" src="/stickers/kein-platz-fuer-nazis.svg" alt="" />
          <img className="sticker-bild" src="/stickers/queer-willkommen.svg" alt="" />
        </div>
      </div>
    </section>
  );
}

export function AppsAbschnitt({ apps, fehler, laedt, erneut }) {
  return (
    <section className="abschnitt container" id="apps" aria-labelledby="h-apps">
      <h2 id="h-apps" className="graffiti">Unsere Apps</h2>
      {laedt ? <Laden text="Apps werden geladen …" />
        : fehler ? <FehlerBox fehler={fehler} erneut={erneut} />
        : !apps?.length ? <Leer titel="Noch keine Apps"><p>Sobald es hier Putzplan, Einkaufsliste und Co. gibt, tauchen sie an dieser Stelle auf.</p></Leer>
        : <ul className="raster liste-schlicht">{apps.map((a) => <AppKachel key={a.name} app={a} />)}</ul>}
    </section>
  );
}

export function NeuesteBeitraege({ daten, fehler, laedt, erneut }) {
  return (
    <section className="abschnitt container" aria-labelledby="h-neu">
      <h2 id="h-neu" className="graffiti">Neu im Blog</h2>
      {laedt ? <Laden text="Beiträge werden geladen …" />
        : fehler ? <FehlerBox fehler={fehler} erneut={erneut} />
        : !daten?.posts?.length ? <Leer titel="Noch nichts da"><p>Der Blog ist noch leer. Schreib den ersten Beitrag, Du brauchst dafür kein Konto.</p><Link className="btn" to="/editor">Beitrag schreiben</Link></Leer>
        : (
          <>
            <div className="raster">{daten.posts.slice(0, 3).map((p) => <PostKarte key={p.id} post={p} />)}</div>
            <p className="mehr"><Link className="btn btn--sekundaer" to="/blog">Alle Beiträge</Link></p>
          </>
        )}
    </section>
  );
}

export default function Start() {
  useTitel('');
  const apps = useLaden(() => api.apps(), []);
  const posts = useLaden(() => api.posts({ page: 1 }), []);
  // Sprungziele wie /#apps oder /#haltung: erst scrollen, wenn Beiträge und Apps geladen sind.
  // Vorher verschiebt der nachladende Inhalt die Abschnitte und der Sprung landet daneben.
  const fertig = !apps.laedt && !posts.laedt;
  useEffect(() => {
    if (fertig && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [fertig]);
  return (
    <>
      <Willkommen />
      <NeuesteBeitraege {...posts} erneut={posts.neuLaden} />
      <AppsAbschnitt apps={apps.daten} fehler={apps.fehler} laedt={apps.laedt} erneut={apps.neuLaden} />
      <Haltung />
    </>
  );
}
