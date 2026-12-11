import { useState } from 'react';
import { ModerationProvider } from './auth.jsx';
import { gespeicherteSprache, merkeSprache, setzeSprache } from './lib/i18n.js';
import { SpracheProvider, useHtmlLang } from './sprache.jsx';
import { Footer, Navigation } from './layout.jsx';
import { EasterEggs } from './spass.jsx';
import { NurLesenProvider, useNurLesen } from './modus.jsx';
import { NUR_LESEN } from './lib/modus.js';
import { KommVorbeiSeite } from './nurlesen.jsx';
import { RouterProvider, useRoute } from './router.jsx';
import Start from './seiten/Start.jsx';
import Blog from './seiten/Blog.jsx';
import Beitrag from './seiten/Beitrag.jsx';
import Editor from './seiten/Editor.jsx';
import NichtGefunden from './seiten/NichtGefunden.jsx';
import Vorschlaege from './seiten/Vorschlaege.jsx';
import Vorschlag, { VorschlagNeu } from './seiten/Vorschlag.jsx';

const SEITEN = {
  start: Start, blog: Blog, beitrag: Beitrag,
  'editor-neu': Editor, editor: Editor, 404: NichtGefunden,
  vorschlaege: Vorschlaege, vorschlag: Vorschlag, 'vorschlag-neu': VorschlagNeu,
};

// In der Nur-Lese-Ansicht führen alle Schreibseiten zum „Komm vorbei“-Hinweis.
const SCHREIBSEITEN = ['editor-neu', 'editor', 'vorschlag-neu'];

function Seite() {
  const route = useRoute();
  const nurLesen = useNurLesen();
  const Komponente = nurLesen && SCHREIBSEITEN.includes(route.name) ? KommVorbeiSeite : SEITEN[route.name] || NichtGefunden;
  return <Komponente key={route.pfad} />;
}

export default function App({ url, moderation, nurLesen = NUR_LESEN, sprache: startSprache }) {
  // Die Sprache wird vor dem ersten Rendern der Seiten gesetzt; ein Wechsel rendert über den State alles neu.
  const [sprache, setSprache] = useState(() => setzeSprache(startSprache ?? gespeicherteSprache() ?? 'de'));
  useHtmlLang(sprache);
  const wechseln = (neu) => { merkeSprache(setzeSprache(neu)); setSprache(neu); };
  setzeSprache(sprache);
  return (
    <SpracheProvider value={{ sprache, wechseln }}>
    <NurLesenProvider value={nurLesen}>
    <RouterProvider url={url}>
      <ModerationProvider startStatus={moderation}>
        <Navigation />
        <main id="inhalt" tabIndex={-1}><Seite /></main>
        <Footer />
        <EasterEggs />
      </ModerationProvider>
    </RouterProvider>
    </NurLesenProvider>
    </SpracheProvider>
  );
}
