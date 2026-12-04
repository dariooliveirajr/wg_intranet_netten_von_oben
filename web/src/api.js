// fetch-Wrapper für die JSON-API (siehe docs/DESIGN.md, API-Vertrag).
import { baueQuery } from './lib/routes.js';
import { holeStimmkennung } from './lib/token.js';

export class ApiFehler extends Error {
  constructor(message, status) { super(message); this.name = 'ApiFehler'; this.status = status; }
}

const STANDARDTEXTE = {
  400: 'Die Eingabe passt nicht. Bitte prüfe sie noch einmal.',
  401: 'Das Passwort stimmt nicht.',
  403: 'Das darfst Du leider nicht.',
  404: 'Das gibt es nicht (mehr).',
  413: 'Die Datei ist zu groß (höchstens 5 MB).',
  415: 'Dieses Dateiformat wird nicht unterstützt.',
  507: 'Der Speicher für Bilder ist voll. Sag bitte in der WG Bescheid.',
  429: 'Zu viele Versuche. Warte kurz und probiere es dann noch einmal.',
};

export function fehlertext(status, daten) {
  if (daten && typeof daten.error === 'string' && daten.error) return daten.error;
  if (STANDARDTEXTE[status]) return STANDARDTEXTE[status];
  if (status >= 500) return 'Auf dem Server ist etwas schiefgegangen. Versuch es gleich noch einmal.';
  return `Unerwarteter Fehler (${status}).`;
}

async function anfrage(methode, pfad, { json, roh, typ, token, stimme } = {}) {
  const headers = {};
  if (token) headers['X-Edit-Token'] = token;
  if (stimme) headers['X-Voter-Id'] = holeStimmkennung();
  let body;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  else if (roh !== undefined) { headers['Content-Type'] = typ; body = roh; }
  else if (methode === 'POST') { headers['Content-Type'] = 'application/json'; body = '{}'; }
  let res;
  try {
    res = await fetch(pfad, { method: methode, headers, body, credentials: 'same-origin' });
  } catch {
    throw new ApiFehler('Der Server ist gerade nicht erreichbar. Bist Du noch im WLAN?', 0);
  }
  if (res.status === 204) { await res.text().catch(() => ''); return null; }
  let daten = null;
  try { daten = await res.json(); } catch { /* kein JSON */ }
  if (!res.ok) throw new ApiFehler(fehlertext(res.status, daten), res.status);
  return daten;
}

export const api = {
  apps: () => anfrage('GET', '/api/apps'),
  posts: ({ page = 1, q = '', tag = '' } = {}) => anfrage('GET', `/api/posts${baueQuery({ page: page > 1 ? page : '', q, tag })}`),
  post: (slug) => anfrage('GET', `/api/posts/${encodeURIComponent(slug)}`),
  postAnlegen: (daten) => anfrage('POST', '/api/posts', { json: daten }),
  postAendern: (id, daten, token) => anfrage('PUT', `/api/posts/${encodeURIComponent(id)}`, { json: daten, token }),
  postLoeschen: (id, token) => anfrage('DELETE', `/api/posts/${encodeURIComponent(id)}`, { token }),
  me: () => anfrage('GET', '/api/auth/me'),
  login: (password) => anfrage('POST', '/api/auth/login', { json: { password } }),
  logout: () => anfrage('POST', '/api/auth/logout'),
  vorschlaege: ({ page = 1, q = '', zustand = '', sort = '' } = {}) =>
    anfrage('GET', `/api/suggestions${baueQuery({ page: page > 1 ? page : '', q, zustand, sort })}`, { stimme: true }),
  vorschlag: (id) => anfrage('GET', `/api/suggestions/${encodeURIComponent(id)}`, { stimme: true }),
  vorschlagAnlegen: (daten) => anfrage('POST', '/api/suggestions', { json: daten, stimme: true }),
  vorschlagAendern: (id, daten, token) => anfrage('PUT', `/api/suggestions/${encodeURIComponent(id)}`, { json: daten, token, stimme: true }),
  vorschlagLoeschen: (id, token) => anfrage('DELETE', `/api/suggestions/${encodeURIComponent(id)}`, { token }),
  vorschlagStatus: (id, status, token) => anfrage('PUT', `/api/suggestions/${encodeURIComponent(id)}/status`, { json: { status }, token, stimme: true }),
  abstimmen: (id, dafuer) => anfrage(dafuer ? 'PUT' : 'DELETE', `/api/suggestions/${encodeURIComponent(id)}/vote`, { stimme: true }),
  kommentieren: (id, daten) => anfrage('POST', `/api/suggestions/${encodeURIComponent(id)}/comments`, { json: daten }),
  kommentarLoeschen: (id, kid, token) => anfrage('DELETE', `/api/suggestions/${encodeURIComponent(id)}/comments/${encodeURIComponent(kid)}`, { token }),
  upload: (datei) => anfrage('POST', '/api/uploads', { roh: datei, typ: datei.type }),
};
