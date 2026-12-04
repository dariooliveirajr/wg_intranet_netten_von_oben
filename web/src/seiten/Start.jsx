import { useState } from 'react';
import { api } from '../api.js';
import { useLaden, useTitel } from '../hooks.js';
import { Link } from '../router.jsx';
import { FehlerBox, Laden, Leer, PostKarte } from '../components.jsx';
import { useNurLesen } from '../modus.jsx';
import { KommVorbei, Stempel } from '../nurlesen.jsx';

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

/** Selbstironie: ehrliche Selbstauskunft, mit Kleingedrucktem zum Aufklappen. */
export const ALTERNATIV = [
  {
    id: 'party', sticker: 'Kommerz-Party? Nö.', farbe: 'rot',
    text: 'Wir gehen nicht auf kommerzielle Partys. Wir gehen auf alternative Partys. Die kosten auch 18 € Eintritt, aber aus Überzeugung.',
    klein: 'Die Schlange vor dem Club ist auch alternativ. Sie ist nur länger.',
  },
  {
    id: 'secondhand', sticker: 'Secondhand oder gar nicht', farbe: 'tuerkis',
    text: 'Unsere Klamotten hatten schon ein Leben vor uns. Manche sogar zwei. Neu kaufen ist sooo Mainstream.',
    klein: 'Die Vintage-Jacke für 89 € zählt trotzdem als Secondhand. Sagen wir.',
  },
  {
    id: 'vegan', sticker: 'Wir versuchen vegan', farbe: 'creme',
    text: 'Versuchen ist das Schlüsselwort. Hafermilch ist Pflicht, Linsen sind Grundnahrungsmittel, Nährhefe ist Gewürz.',
    klein: 'Der Bergkäse im Kühlschrank gehört offiziell niemandem. Wer ihn isst, war es nicht.',
  },
  {
    id: 'musik', sticker: 'Pop? Kenn ich nicht.', farbe: 'schwarz',
    text: 'Wir hören lieber alternative, nicht-kommerzielle Musik. Wenn Du sie nicht verstehst, liegt das daran, dass Du nicht cool genug bist.',
    klein: 'Bei Spotify Wrapped schauen trotzdem alle heimlich nach, ob sie in den Top 0,5 % sind.',
  },
  {
    id: 'berufe', sticker: 'Alternative Berufe', farbe: 'tuerkis',
    text: 'Hier wohnen Kostümdesign, Schauspiel, Regie, Anthropologie und alternative IT gegen Business. Zusammen könnten wir einen Film über eine WG drehen. Mit Feldforschung.',
    klein: 'Die alternative IT hat dieses Intranet gebaut. Gegen Business. Mit Kubernetes.',
  },
  {
    id: 'matcha', sticker: 'Pilates & Matcha', farbe: 'rot',
    text: 'Trotzdem gehen wir im Belgischen Viertel zum Pilates und trinken danach Matcha. Das ist kein Widerspruch, das ist ein Lifestyle.',
    klein: 'Hafer-Matcha-Latte, extra Schaum, Mehrwegbecher. Alternativ natürlich.',
  },
];

function AlternativKarte({ eintrag }) {
  const [offen, setOffen] = useState(false);
  const id = `klein-${eintrag.id}`;
  return (
    <li className="karte alternativ__karte">
      <p className={`sticker sticker--${eintrag.farbe}`}>{eintrag.sticker}</p>
      <p>{eintrag.text}</p>
      <button type="button" className="alternativ__knopf" aria-expanded={offen} aria-controls={id} onClick={() => setOffen((o) => !o)}>
        {offen ? 'Kleingedrucktes zuklappen' : 'Kleingedrucktes'}
      </button>
      <p id={id} className="alternativ__klein" hidden={!offen}>{eintrag.klein}</p>
    </li>
  );
}

export function Alternativ() {
  return (
    <section className="abschnitt container alternativ" id="alternativ" aria-labelledby="h-alternativ">
      <h2 id="h-alternativ" className="graffiti">Wir sind ja sooo alternativ</h2>
      <p className="seite__einleitung">Eine ehrliche Selbstauskunft. Bitte nicht weitersagen, sonst ist es nicht mehr underground.</p>
      <ul className="raster liste-schlicht alternativ__liste">
        {ALTERNATIV.map((e) => <AlternativKarte key={e.id} eintrag={e} />)}
      </ul>
      <p className="alternativ__fuss">Psst: Auf dieser Seite sind noch ein paar Geheimnisse versteckt. Wer cool genug ist, findet sie.</p>
    </section>
  );
}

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
  const nurLesen = useNurLesen();
  return (
    <section className="hero" aria-labelledby="h-willkommen">
      <div className="container hero__inhalt hero__raster">
        <div className="hero__haupt">
          <div className="hero__logo-rahmen">
            <h1 id="h-willkommen" className="hero__h1">
              <img className="hero__logo" src="/logo-transparent.svg" alt="Die Netten von Oben" width="544" height="340" />
            </h1>
            {nurLesen && <Stempel />}
          </div>
          {nurLesen ? (
            <p className="hero__text">
              Willkommen im Intranet unserer WG, heute ausnahmsweise auch für Dich da draußen. Lies, was oben im Haus so passiert,
              was wir uns vorgenommen haben und worüber wir gerade streiten. Anfassen ist nicht, nur gucken.
            </p>
          ) : (
            <p className="hero__text">
              Willkommen im Intranet der WG. Hier gibt es den Blog, unsere Apps und alles, was oben im Haus passiert.
              Schreib einen Beitrag, lies, was die anderen so treiben, und bring Deine Ideen mit.
            </p>
          )}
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
  const nurLesen = useNurLesen();
  return (
    <section className="abschnitt container" aria-labelledby="h-neu">
      <h2 id="h-neu" className="graffiti">Neu im Blog</h2>
      {laedt ? <Laden text="Beiträge werden geladen …" />
        : fehler ? <FehlerBox fehler={fehler} erneut={erneut} />
        : !daten?.posts?.length ? (nurLesen
          ? <Leer titel="Noch nichts da"><p>Der Blog ist noch leer. Wir sind wohl gerade beim Pilates.</p></Leer>
          : <Leer titel="Noch nichts da"><p>Der Blog ist noch leer. Schreib den ersten Beitrag, Du brauchst dafür kein Konto.</p><Link className="btn" to="/editor">Beitrag schreiben</Link></Leer>)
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
  const nurLesen = useNurLesen();
  const apps = useLaden(() => api.apps(), []);
  const posts = useLaden(() => api.posts({ page: 1 }), []);
  return (
    <>
      <Willkommen />
      {nurLesen && <section className="abschnitt container" aria-label="Mitmachen"><KommVorbei /></section>}
      <NeuesteBeitraege {...posts} erneut={posts.neuLaden} />
      <AppsAbschnitt apps={apps.daten} fehler={apps.fehler} laedt={apps.laedt} erneut={apps.neuLaden} />
      <Alternativ />
      <Haltung />
    </>
  );
}
