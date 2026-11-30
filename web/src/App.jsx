import { AuthProvider } from './auth.jsx';
import { Footer, Navigation } from './layout.jsx';
import { RouterProvider, useRoute } from './router.jsx';
import Start from './seiten/Start.jsx';
import Blog from './seiten/Blog.jsx';
import Beitrag from './seiten/Beitrag.jsx';
import Login from './seiten/Login.jsx';
import MeineBeitraege from './seiten/MeineBeitraege.jsx';
import Editor from './seiten/Editor.jsx';
import NichtGefunden from './seiten/NichtGefunden.jsx';

const SEITEN = {
  start: Start, blog: Blog, beitrag: Beitrag, login: Login, meine: MeineBeitraege,
  'editor-neu': Editor, editor: Editor, 404: NichtGefunden,
};

function Seite() {
  const route = useRoute();
  const Komponente = SEITEN[route.name] || NichtGefunden;
  return <Komponente key={route.pfad} />;
}

export default function App({ url, nutzer }) {
  return (
    <RouterProvider url={url}>
      <AuthProvider startNutzer={nutzer}>
        <Navigation />
        <main id="inhalt" tabIndex={-1}><Seite /></main>
        <Footer />
      </AuthProvider>
    </RouterProvider>
  );
}
