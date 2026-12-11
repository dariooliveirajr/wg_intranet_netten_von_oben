// Nur-Lese-Ansicht (ADR 0012): beantwortet die Leseanfragen der App aus den exportierten JSON-Dateien.
import { t } from './i18n.js';
// Gleiche Antwortformen wie die API (siehe docs/DESIGN.md), damit die Seiten nichts davon merken.
export const POST_PAGE_SIZE = 10;
export const VORSCHLAG_PAGE_SIZE = 20;
const OFFEN = ['offen', 'geplant'];

const enthaelt = (q, ...texte) => {
  const n = q.toLowerCase();
  return texte.some((t) => String(t || '').toLowerCase().includes(n));
};
const neuesteZuerst = (a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id);
const seite = (liste, page, groesse) => liste.slice((page - 1) * groesse, page * groesse);
const ohneBody = ({ body, comments, ...rest }) => rest; // eslint-disable-line no-unused-vars

export function postsListe({ posts }, { page = 1, q = '', tag = '' } = {}) {
  page = Math.max(1, Number(page) || 1);
  q = String(q).trim().slice(0, 100);
  tag = String(tag).trim().toLowerCase();
  const treffer = posts
    .filter((p) => (!q || enthaelt(q, p.title, p.body)) && (!tag || p.tags.includes(tag)))
    .sort(neuesteZuerst);
  return { posts: seite(treffer, page, POST_PAGE_SIZE).map(ohneBody), total: treffer.length, page, pageSize: POST_PAGE_SIZE };
}

/** Wie GET /api/posts/:slug; wirft { status: 404 }, wenn es ihn nicht gibt. */
export function postNachSlug({ posts, redirects = {} }, slug) {
  const p = posts.find((x) => x.slug === slug);
  if (p) return p;
  if (redirects[slug]) return { redirectTo: redirects[slug] };
  throw Object.assign(new Error(t('Beitrag nicht gefunden.')), { status: 404 });
}

const SORTIERUNG = {
  beliebt: (a, b) => b.votes - a.votes || neuesteZuerst(a, b),
  neu: neuesteZuerst,
  diskutiert: (a, b) => b.commentCount - a.commentCount || neuesteZuerst(a, b),
};

export function vorschlaegeListe({ suggestions }, { page = 1, q = '', zustand = '', sort = '' } = {}) {
  page = Math.max(1, Number(page) || 1);
  zustand = ['offen', 'geschlossen', 'alle'].includes(zustand) ? zustand : 'offen';
  sort = Object.hasOwn(SORTIERUNG, sort) ? sort : 'beliebt';
  q = String(q).trim().slice(0, 100);
  const gesucht = suggestions.filter((s) => !q || enthaelt(q, s.title, s.body));
  const offen = gesucht.filter((s) => OFFEN.includes(s.status)).length;
  const treffer = gesucht
    .filter((s) => zustand === 'alle' || (zustand === 'offen') === OFFEN.includes(s.status))
    .sort(SORTIERUNG[sort]);
  return {
    suggestions: seite(treffer, page, VORSCHLAG_PAGE_SIZE).map(({ body, comments, ...rest }) => rest), // eslint-disable-line no-unused-vars
    total: treffer.length, page, pageSize: VORSCHLAG_PAGE_SIZE, zustand, sort,
    counts: { offen, geschlossen: gesucht.length - offen, alle: gesucht.length },
  };
}

export function vorschlagNachId({ suggestions }, id) {
  const s = suggestions.find((x) => String(x.id) === String(id));
  if (!s) throw Object.assign(new Error(t('Vorschlag nicht gefunden.')), { status: 404 });
  return s;
}
