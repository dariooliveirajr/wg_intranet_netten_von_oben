import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLaden, useTitel } from '../hooks.js';
import { Link } from '../router.jsx';
import { FehlerBox, Laden, Leer, PostKarte } from '../components.jsx';
import { useNurLesen } from '../modus.jsx';
import { KommVorbei, Stempel } from '../nurlesen.jsx';
import { t } from '../lib/i18n.js';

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
    id: 'secondhand', sticker: 'Secondhand-Liebe', bild: '/stickers/secondhand-liebe.svg',
    text: 'Wir kaufen fast alles secondhand: vom Flohmarkt, aus dem Umsonstladen, von Kleinanzeigen. Nachhaltig, günstig und mit Geschichte.',
    klein: 'Manche von uns würden trotzdem sehr gern mal 300 € für eine Jacke ausgeben. Nur so, zum Ausprobieren.',
  },
  {
    id: 'vegan', sticker: 'Wir versuchen vegan', bild: '/stickers/wir-versuchen-vegan.svg',
    text: 'Hafermilch, Linsen und Tofu: Die WG lebt vegan, fast. Unser ITler isst noch Fleisch. Es tut ihm wirklich leid, und er arbeitet daran, sich unserem alternativen Lifestyle anzupassen.',
    klein: 'Aktueller Stand: Er hat Tofu probiert. Zweimal. Wir sind stolz auf ihn.',
  },
  {
    id: 'musik', sticker: 'Musikgeschmack: Regie', bild: '/stickers/musikgeschmack-regie.svg',
    text: 'Wer bei uns Musik auflegt, entscheidet die Stimmung. Wenn unser Regisseur dran ist, wird es experimentell: Walgesänge, isländischer Free Jazz, eine Band aus drei Leuten und einem Staubsauger.',
    klein: 'Er sagt, man muss es „im Kontext“ hören. Wir warten noch auf den Kontext.',
  },
  {
    id: 'pasta', sticker: 'Chef de Pasta', bild: '/stickers/chef-de-pasta.svg',
    text: 'Unser Regisseur kocht jeden Tag Pasta. Aber nie einfach nur Pasta: Es gibt Trüffelöl, 36 Monate gereiften Parmesan und Pilze, die er selbst im Wald gesammelt hat. Dazu inszeniert er das ganze Ambiente: warmes, gedimmtes Licht statt Deckenlampe, und im Hintergrund läuft seine komische Musik.',
    klein: 'Jeder Teller ist eine Premiere, jeder Löffel ein Auftritt. So macht das eine Diva.',
  },
  {
    id: 'berufe', sticker: 'Kreative WG', bild: '/stickers/kreative-wg.svg',
    text: 'Hier wohnen Kostümdesign, Schauspiel, Regie, Anthropologie und eine Prise IT. Zusammen könnten wir einen Film über eine WG drehen, inklusive Kostümen, Feldforschung und einer eigenen Website.',
    klein: 'Die Website gibt es schon. Du bist gerade drauf.',
  },
  {
    id: 'matcha', sticker: 'Pilates & Matcha', bild: '/stickers/pilates-und-matcha.svg',
    text: 'Wir gehen im Belgischen Viertel zum Pilates und trinken danach Matcha. Ob das ein Widerspruch ist? Wir nennen es Lifestyle.',
    klein: 'Hafer-Matcha-Latte, extra Schaum. Wir geben uns Mühe.',
  },
];

function AlternativSticker({ eintrag }) {
  const [offen, setOffen] = useState(false);
  const id = `klein-${eintrag.id}`;
  return (
    <li className="alternativ__eintrag">
      <img className="sticker-bild alternativ__bild" src={eintrag.bild} alt="" width="176" height="176" loading="lazy" />
      <div>
        <h3>{t(eintrag.sticker)}</h3>
        <p>{t(eintrag.text)}</p>
        <button type="button" className="alternativ__knopf" aria-expanded={offen} aria-controls={id} onClick={() => setOffen((o) => !o)}>
          {offen ? t('Kleingedrucktes zuklappen') : t('Kleingedrucktes')}
        </button>
        <p id={id} className="alternativ__klein" hidden={!offen}>{t(eintrag.klein)}</p>
      </div>
    </li>
  );
}

/** Die Sticker-Wand: eine OSB-Platte wie bei uns im Flur, die Sticker kleben drauf. */
export function Alternativ() {
  return (
    <section className="abschnitt alternativ" id="alternativ" aria-labelledby="h-alternativ">
      <div className="container">
        <h2 id="h-alternativ" className="graffiti">{t('Wir sind ja sooo alternativ')}</h2>
        <p className="alternativ__einleitung">{t('Eine ehrliche Selbstauskunft, mit einem Augenzwinkern.')}</p>
        <ul className="alternativ__liste liste-schlicht">
          {ALTERNATIV.map((e) => <AlternativSticker key={e.id} eintrag={e} />)}
        </ul>
        <p className="alternativ__fuss">{t('Psst: Auf dieser Seite sind noch ein paar Überraschungen versteckt. Viel Spaß beim Suchen!')}</p>
      </div>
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
        ? <a className="btn btn--sekundaer" href={app.url} target="_blank" rel="noopener noreferrer">{t('Öffnen')}<span className="sr-only">: {app.name}</span></a>
        : <Link className="btn btn--sekundaer" to={app.url}>{t('Öffnen')}<span className="sr-only">: {app.name}</span></Link>}
    </li>
  );
}

export function Haltung() {
  return (
    <section className="abschnitt haltung" id="haltung" aria-labelledby="h-haltung">
      <div className="container">
        <h2 id="h-haltung" className="graffiti">{t('Unsere Haltung')}</h2>
        <p className="haltung__einleitung">{t('Wir sind keine Partei und kein Verein, nur eine WG. Aber neutral sind wir nicht. Das hier steht an unserer Wand und in unserem Kopf:')}</p>
        <ul className="haltung__liste liste-schlicht">
          {HALTUNG.map((h) => (
            <li key={h.id} className="haltung__eintrag">
              <img className="sticker-bild" src={h.bild} alt="" width="176" height="176" loading="lazy" />
              <div>
                <h3>{t(h.titel)}</h3>
                <p>{t(h.text)}</p>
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
              {t('Willkommen im Intranet unserer WG, heute ausnahmsweise auch für Dich da draußen. Lies, was oben im Haus so passiert, was wir uns vorgenommen haben und worüber wir gerade streiten. Anfassen ist nicht, nur gucken.')}
            </p>
          ) : (
            <p className="hero__text">
              {t('Willkommen im Intranet der WG. Hier gibt es den Blog, unsere Apps und alles, was oben im Haus passiert. Schreib einen Beitrag, lies, was die anderen so treiben, und bring Deine Ideen mit.')}
            </p>
          )}
          <div className="zeile">
            <Link className="btn" to="/blog">{t('Zum Blog')}</Link>
            <a className="btn btn--sekundaer" href="#apps">{t('Alle Apps')}</a>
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
      <h2 id="h-apps" className="graffiti">{t('Unsere Apps')}</h2>
      {laedt ? <Laden text={t('Apps werden geladen …')} />
        : fehler ? <FehlerBox fehler={fehler} erneut={erneut} />
        : !apps?.length ? <Leer titel={t('Noch keine Apps')}><p>{t('Sobald es hier Putzplan, Einkaufsliste und Co. gibt, tauchen sie an dieser Stelle auf.')}</p></Leer>
        : <ul className="raster liste-schlicht">{apps.map((a) => <AppKachel key={a.name} app={a} />)}</ul>}
    </section>
  );
}

export function NeuesteBeitraege({ daten, fehler, laedt, erneut }) {
  const nurLesen = useNurLesen();
  return (
    <section className="abschnitt container" aria-labelledby="h-neu">
      <h2 id="h-neu" className="graffiti">{t('Neu im Blog')}</h2>
      {laedt ? <Laden text={t('Beiträge werden geladen …')} />
        : fehler ? <FehlerBox fehler={fehler} erneut={erneut} />
        : !daten?.posts?.length ? (nurLesen
          ? <Leer titel={t('Noch nichts da')}><p>{t('Der Blog ist noch leer. Wir sind wohl gerade beim Pilates.')}</p></Leer>
          : <Leer titel={t('Noch nichts da')}><p>{t('Der Blog ist noch leer. Schreib den ersten Beitrag, Du brauchst dafür kein Konto.')}</p><Link className="btn" to="/editor">{t('Beitrag schreiben')}</Link></Leer>)
        : (
          <>
            <div className="raster">{daten.posts.slice(0, 3).map((p) => <PostKarte key={p.id} post={p} />)}</div>
            <p className="mehr"><Link className="btn btn--sekundaer" to="/blog">{t('Alle Beiträge')}</Link></p>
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
  // Sprungziele wie /#apps oder /#haltung: erst scrollen, wenn Beiträge und Apps geladen sind.
  // Vorher verschiebt der nachladende Inhalt die Abschnitte und der Sprung landet daneben.
  const fertig = !apps.laedt && !posts.laedt;
  useEffect(() => {
    if (fertig && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [fertig]);
  return (
    <>
      <Willkommen />
      {nurLesen && <section className="abschnitt container" aria-label={t('Mitmachen')}><KommVorbei /></section>}
      <NeuesteBeitraege {...posts} erneut={posts.neuLaden} />
      <AppsAbschnitt apps={apps.daten} fehler={apps.fehler} laedt={apps.laedt} erneut={apps.neuLaden} />
      <Alternativ />
      <Haltung />
    </>
  );
}
