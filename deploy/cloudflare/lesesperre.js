// Passwortsperre für die Nur-Lese-Ansicht auf Cloudflare Pages (ADR 0012, Nachtrag).
// scripts/build.mjs --readonly bündelt sie über worker.js nach web/dist-readonly/_worker.js. Pages führt sie dann
// vor jeder Anfrage aus („Advanced Mode“), ausgeliefert wird sie selbst nie.
//
// Ohne gültiges Cookie gibt es nur die Passwortseite, keine App, keine Daten, keine Fotos.
// Im Repository steht nur der SHA-256 des Passworts. Ein anderes Passwort: in Cloudflare unter
// Pages → Settings → Variables and Secrets das Secret WG_LESE_PASSWORT setzen (überschreibt den Hash).
// Ändert sich das Passwort, sind alle alten Cookies ungültig.

export const PASSWORT_SHA256 = '961c24c261d7477f142f2aa5d97b75a656f7b72b28161ac88775bcdad6c739b8';
export const COOKIE = 'wg_lesen';
const TAGE = 30;
const ANMELDEN = '/__anmelden';
const ABMELDEN = '/__abmelden';

// Dieselben Header wie server/app.js und _headers, auch für die Antworten dieses Workers.
const SICHERHEIT = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  'X-Robots-Tag': 'noindex, nofollow',
};

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

function gleich(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function sollHash(env) {
  return env?.WG_LESE_PASSWORT ? sha256(env.WG_LESE_PASSWORT) : PASSWORT_SHA256;
}

/** Cookie-Wert: HMAC über den Passwort-Hash, so wird jedes alte Cookie mit einem neuen Passwort ungültig. */
export async function cookieWert(hash) {
  const key = await crypto.subtle.importKey('raw', enc.encode(hash), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode('wg-lesen-v1')));
}

function cookieLesen(request) {
  for (const teil of (request.headers.get('Cookie') || '').split(';')) {
    const [k, ...v] = teil.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return '';
}

/** Nur Pfade auf derselben Seite als Ziel nach der Anmeldung, nie fremde Adressen. */
export function sichererPfad(p) {
  return typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/\\') && !p.startsWith(ANMELDEN) ? p : '/';
}

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function passwortSeite({ weiter = '/', falsch = false } = {}) {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#6E1219">
<title>Klingeln bei den Netten von Oben</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.5rem;background:#6E1219;color:#F4ECDC;
    font-family:"Source Sans 3","Segoe UI",system-ui,-apple-system,Arial,sans-serif;font-size:1.1rem;line-height:1.5}
  main{width:min(100%,30rem);background:#F4ECDC;color:#0F0F0F;border:4px solid #0F0F0F;box-shadow:0 0 0 5px #F4ECDC,12px 12px 0 5px #0F0F0F;padding:2rem;transform:rotate(-1deg)}
  h1{font-family:"Archivo Black","Arial Black",Impact,sans-serif;text-transform:uppercase;font-size:1.7rem;line-height:1.1;margin:0 0 1rem}
  .sticker{display:inline-block;margin:0 0 1rem;padding:.3rem .8rem;background:#5FA9A6;border:3px solid #0F0F0F;font-family:"Archivo Black","Arial Black",sans-serif;text-transform:uppercase;font-size:.9rem;transform:rotate(-3deg)}
  label{display:block;font-family:"Archivo Black","Arial Black",sans-serif;text-transform:uppercase;font-size:.9rem;margin:1.25rem 0 .35rem}
  input{width:100%;font:inherit;padding:.6rem .7rem;border:3px solid #0F0F0F;background:#fff;color:#0F0F0F}
  button{margin-top:1rem;font-family:"Archivo Black","Arial Black",sans-serif;text-transform:uppercase;font-size:1rem;padding:.7rem 1.3rem;background:#A8202B;color:#F4ECDC;border:3px solid #0F0F0F;box-shadow:4px 4px 0 #0F0F0F;cursor:pointer}
  button:hover{background:#6E1219}
  :focus-visible{outline:4px solid #FFD84D;outline-offset:2px}
  .fehler{background:#A8202B;color:#F4ECDC;padding:.5rem .8rem;border:3px solid #0F0F0F;font-weight:700}
  .klein{font-size:.9rem;font-style:italic;margin-top:1.25rem}
</style>
</head>
<body>
<main>
  <p class="sticker">Nur für Freund:innen</p>
  <h1>Die Netten von Oben</h1>
  <p>Hier geht es zu unserer Nur-Lese-Ansicht. Ohne Passwort bleibt die Tür zu, wie unten an der Haustür.</p>
  ${falsch ? '<p class="fehler" role="alert">Das war nicht das richtige Passwort. Probier es noch mal.</p>' : ''}
  <form method="post" action="${ANMELDEN}">
    <input type="hidden" name="weiter" value="${esc(weiter)}">
    <label for="passwort">Passwort</label>
    <input id="passwort" name="passwort" type="password" autocomplete="current-password" required autofocus>
    <button type="submit">Reinkommen</button>
  </form>
  <p class="klein">Passwort vergessen? Frag uns. Wir sind die, die oben wohnen.</p>
</main>
</body>
</html>
`;
}

function mitHeadern(res, extra = {}) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries({ ...SICHERHEIT, ...extra })) r.headers.set(k, v);
  return r;
}

const html = (body, status, extra = {}) => mitHeadern(new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } }), { 'Cache-Control': 'no-store', ...extra });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const hash = await sollHash(env);
    const erwartet = await cookieWert(hash);
    // Für die Passwortseite selbst: das Favicon darf ohne Anmeldung.
    if (url.pathname === '/favicon.svg' || url.pathname === '/robots.txt') return mitHeadern(await env.ASSETS.fetch(request));

    if (url.pathname === ANMELDEN && request.method === 'POST') {
      let form;
      try { form = await request.formData(); } catch { form = new FormData(); }
      const weiter = sichererPfad(String(form.get('weiter') || '/'));
      const passwort = String(form.get('passwort') || '');
      if (passwort && gleich(await sha256(passwort), hash)) {
        return mitHeadern(new Response(null, { status: 303, headers: { Location: weiter } }), {
          'Set-Cookie': `${COOKIE}=${erwartet}; Path=/; Max-Age=${TAGE * 86400}; HttpOnly; Secure; SameSite=Lax`,
          'Cache-Control': 'no-store',
        });
      }
      return html(passwortSeite({ weiter, falsch: true }), 401);
    }
    if (url.pathname === ABMELDEN) {
      return mitHeadern(new Response(null, { status: 303, headers: { Location: '/' } }), {
        'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
        'Cache-Control': 'no-store',
      });
    }

    if (!gleich(cookieLesen(request), erwartet)) {
      return html(passwortSeite({ weiter: sichererPfad(url.pathname + url.search) }), 401);
    }
    // Angemeldet: alles wie bisher aus den statischen Dateien (unbekannte Pfade fallen auf index.html zurück).
    // Private Caches only: angemeldete Inhalte sollen in keinem geteilten Cache landen.
    const res = mitHeadern(await env.ASSETS.fetch(request));
    if (!res.headers.get('Cache-Control')) res.headers.set('Cache-Control', 'private, no-cache');
    return res;
  },
};
