import { ModerationProvider } from './auth.jsx';
import { Footer, Navigation } from './layout.jsx';
import { EasterEggs } from './spass.jsx';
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

function Seite() {
  const route = useRoute();
  const Komponente = SEITEN[route.name] || NichtGefunden;
  return <Komponente key={route.pfad} />;
}

export default function App({ url, moderation }) {
  return (
    <RouterProvider url={url}>
      <ModerationProvider startStatus={moderation}>
        <Navigation />
        <main id="inhalt" tabIndex={-1}><Seite /></main>
        <Footer />
        <EasterEggs />
      </ModerationProvider>
    </RouterProvider>
  );
}
