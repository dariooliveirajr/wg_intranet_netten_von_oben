// Kleiner Router auf der History-API (ADR 0003).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { istInternerPfad, matchRoute } from './lib/routes.js';
import { t } from './lib/i18n.js';

const RouterKontext = createContext(null);

// Blocker für "ungespeicherte Änderungen": eine Funktion, die true liefert, wenn Navigation erlaubt ist.
let blocker = null;
export function setzeBlocker(fn) { blocker = fn; }

function aktuelleUrl() {
  return typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search;
}

export function RouterProvider({ children, url: startUrl }) {
  const [url, setUrl] = useState(startUrl ?? aktuelleUrl());

  useEffect(() => {
    const beiPop = () => {
      if (blocker && !blocker()) { window.history.pushState(null, '', url); return; }
      setUrl(aktuelleUrl());
    };
    window.addEventListener('popstate', beiPop);
    return () => window.removeEventListener('popstate', beiPop);
  }, [url]);

  const navigate = useCallback((ziel, { ersetzen = false } = {}) => {
    if (blocker && !blocker()) return false;
    if (ziel !== aktuelleUrl()) window.history[ersetzen ? 'replaceState' : 'pushState'](null, '', ziel);
    setUrl(ziel);
    const [, hash] = ziel.split('#');
    if (hash) setTimeout(() => document.getElementById(hash)?.scrollIntoView(), 0);
    else window.scrollTo(0, 0);
    return true;
  }, []);

  const wert = useMemo(() => ({ url, route: matchRoute(url), navigate }), [url, navigate]);
  return <RouterKontext.Provider value={wert}>{children}</RouterKontext.Provider>;
}

export function useRoute() {
  const k = useContext(RouterKontext);
  if (!k) throw new Error('useRoute braucht einen RouterProvider');
  return k.route;
}

export function useNavigate() {
  const k = useContext(RouterKontext);
  if (!k) throw new Error('useNavigate braucht einen RouterProvider');
  return k.navigate;
}

/** Interner Link: normaler <a>, aber ohne Neuladen. */
export function Link({ to, children, onClick, ...rest }) {
  const k = useContext(RouterKontext);
  const beiKlick = (e) => {
    onClick?.(e);
    if (e.defaultPrevented || !k || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target === '_blank') return;
    if (!istInternerPfad(to)) return;
    e.preventDefault();
    k.navigate(to);
  };
  return <a href={to} onClick={beiKlick} {...rest}>{children}</a>;
}

/** Warnt bei ungespeicherten Änderungen: beim Schließen des Tabs und bei Navigation in der App. */
export function useUnsavedWarnung(aktiv, text = t('Du hast ungespeicherte Änderungen. Wirklich verlassen?')) {
  useEffect(() => {
    if (!aktiv) return undefined;
    const beiUnload = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', beiUnload);
    setzeBlocker(() => window.confirm(text));
    return () => { window.removeEventListener('beforeunload', beiUnload); setzeBlocker(null); };
  }, [aktiv, text]);
}
