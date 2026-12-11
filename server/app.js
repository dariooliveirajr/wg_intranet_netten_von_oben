import http from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createAuth } from './auth.js';
import { createRouter, HttpError, sendJson } from './router.js';
import { meldung, spracheDerAnfrage } from './sprache.js';
import { registerPosts } from './posts.js';
import { registerUploads } from './uploads.js';
import { registerSuggestions } from './suggestions.js';
import { createStatic } from './static.js';
import { createLimiter } from './limiter.js';
import { DIR_LIMIT_STANDARD } from './uploads.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
};

export function createApp({
  dataDir = './data',
  webDir = join(ROOT, 'web', 'dist'),
  appsFile = join(ROOT, 'apps.json'),
  adminPassword = process.env.WG_ADMIN_PASSWORD,
  loginMaxAttempts = 10,
  loginWindowMs = 15 * 60 * 1000,
  postsMaxPerHour = 10,
  uploadsMaxPerHour = 30,
  votesMaxPerHour = 300,
  rateWindowMs = 60 * 60 * 1000,
  uploadDirMaxBytes = DIR_LIMIT_STANDARD,
} = {}) {
  dataDir = resolve(dataDir);
  mkdirSync(dataDir, { recursive: true });
  const db = openDb(dataDir);
  const auth = createAuth({ dataDir, adminPassword, loginMaxAttempts, loginWindowMs });
  const postLimiter = createLimiter({
    max: postsMaxPerHour,
    windowMs: rateWindowMs,
    message: 'Du hast gerade sehr viele Beiträge geschrieben. Bitte warte etwas und versuch es später noch einmal.',
  });
  const uploadLimiter = createLimiter({
    max: uploadsMaxPerHour,
    windowMs: rateWindowMs,
    message: 'Du hast gerade sehr viele Bilder hochgeladen. Bitte warte etwas und versuch es später noch einmal.',
  });
  const voteLimiter = createLimiter({
    max: votesMaxPerHour,
    windowMs: rateWindowMs,
    message: 'Du hast gerade sehr oft abgestimmt. Bitte warte etwas und versuch es später noch einmal.',
  });
  const router = createRouter();

  router.add('GET', '/api/health', (ctx) => sendJson(ctx.res, 200, { ok: true }));
  router.add('GET', '/api/apps', (ctx) => {
    let apps = [];
    try {
      const data = JSON.parse(readFileSync(appsFile, 'utf8'));
      if (Array.isArray(data)) apps = data;
    } catch {
      // fehlende oder kaputte Datei: leere Liste
    }
    sendJson(ctx.res, 200, apps);
  });
  auth.register(router);
  registerPosts(router, { db, postLimiter });
  registerSuggestions(router, { db, postLimiter, voteLimiter });
  const uploads = registerUploads(router, { dataDir, uploadLimiter, dirMaxBytes: uploadDirMaxBytes });
  const serveStatic = createStatic(webDir);

  const server = http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    try {
      const url = new URL(req.url, 'http://localhost');
      const ctx = { req, res, url, params: {}, admin: false };
      const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
      if (isApi) {
        const m = router.match(req.method, url.pathname);
        if (!m) throw new HttpError(404, 'Nicht gefunden.');
        if (m.methodNotAllowed) throw new HttpError(405, 'Methode nicht erlaubt.');
        ctx.admin = auth.adminFromRequest(req);
        ctx.params = m.params;
        await m.handler(ctx);
        // Nicht gelesenen Anfrage-Body verwerfen, sonst bricht der Browser die Anfrage trotz Antwort ab.
        if (!req.readableEnded) req.resume();
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Methode nicht erlaubt.');
      if (url.pathname.startsWith('/uploads/')) {
        if (!uploads.serve(ctx)) throw new HttpError(404, 'Nicht gefunden.');
        return;
      }
      serveStatic(ctx);
    } catch (err) {
      if (!req.readableEnded) req.resume();
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: meldung(err.message, spracheDerAnfrage(req)) }, err.headers);
      } else {
        console.error(err);
        sendJson(res, 500, { error: meldung('Interner Fehler.', spracheDerAnfrage(req)) });
      }
    }
  });
  server.on('close', () => db.close());
  server.db = db;
  return server;
}
