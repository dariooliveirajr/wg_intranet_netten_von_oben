// Reiner Pfadabgleich des Routers (ohne DOM).
export const ROUTEN = [
  { name: 'start', muster: '/' },
  { name: 'blog', muster: '/blog' },
  { name: 'beitrag', muster: '/blog/:slug' },
  { name: 'beitrag', muster: '/beitrag/:slug' }, // Bearbeitungslink: /beitrag/<slug>#bearbeiten=<token>
  { name: 'editor-neu', muster: '/editor' },
  { name: 'editor', muster: '/editor/:slug' },
  { name: 'vorschlaege', muster: '/vorschlaege' },
  { name: 'vorschlag-neu', muster: '/vorschlaege/neu' },
  { name: 'vorschlag', muster: '/vorschlaege/:id' },
];

function teile(pfad) {
  return pfad.split('/').filter(Boolean);
}

/** Pfad und Query aus "/blog?page=2" trennen. */
export function parseUrl(url) {
  const [ohneHash] = String(url || '/').split('#');
  const i = ohneHash.indexOf('?');
  const pfad = i === -1 ? ohneHash : ohneHash.slice(0, i);
  const query = Object.fromEntries(new URLSearchParams(i === -1 ? '' : ohneHash.slice(i + 1)));
  return { pfad: pfad || '/', query };
}

/** Liefert { name, params, pfad, query }; unbekannte Pfade ergeben name "404". */
export function matchRoute(url, routen = ROUTEN) {
  const { pfad, query } = parseUrl(url);
  const ist = teile(pfad);
  for (const r of routen) {
    const soll = teile(r.muster);
    if (soll.length !== ist.length) continue;
    const params = {};
    let passt = true;
    soll.forEach((s, i) => {
      if (s.startsWith(':')) {
        try { params[s.slice(1)] = decodeURIComponent(ist[i]); } catch { passt = false; }
      } else if (s !== ist[i]) passt = false;
    });
    if (passt) return { name: r.name, params, pfad, query };
  }
  return { name: '404', params: {}, pfad, query };
}

/** Query-Objekt zu "?a=1&b=2"; leere Werte entfallen. */
export function baueQuery(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj || {})) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** Soll ein Klick auf einen Link vom Router behandelt werden? */
export function istInternerPfad(href) {
  return typeof href === 'string' && href.startsWith('/') && !href.startsWith('//') && !href.startsWith('/api/') && !href.startsWith('/uploads/');
}
