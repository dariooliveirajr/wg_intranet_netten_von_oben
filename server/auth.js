import { randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { HttpError, readJson, sendNoContent, sendJson } from './router.js';
import { clientIp, createLimiter } from './limiter.js';

export const COOKIE_NAME = 'wg_session';
export const SESSION_SECONDS = 14 * 24 * 60 * 60;

export function loadSecret(dataDir) {
  const file = join(dataDir, 'secret');
  if (existsSync(file)) {
    const s = readFileSync(file, 'utf8').trim();
    if (s.length >= 32) return s;
  }
  mkdirSync(dataDir, { recursive: true });
  const secret = randomBytes(48).toString('hex');
  writeFileSync(file, secret + '\n', { mode: 0o600 });
  return secret;
}

function sign(key, payload) {
  return createHmac('sha256', key).update(payload).digest('base64url');
}

/** Moderations-Sitzung: `admin.<Ablauf>.<Signatur>`. */
export function createSessionToken(key, now = Date.now()) {
  const payload = `admin.${Math.floor(now / 1000) + SESSION_SECONDS}`;
  return `${payload}.${sign(key, payload)}`;
}

export function verifySessionToken(key, token, now = Date.now()) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'admin' || !/^\d+$/.test(parts[1])) return false;
  const given = Buffer.from(parts[2]);
  const want = Buffer.from(sign(key, `${parts[0]}.${parts[1]}`));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return false;
  return Number(parts[1]) * 1000 >= now;
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function cookieHeader(value, maxAge) {
  return `${COOKIE_NAME}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`;
}

/** Zeitkonstanter Vergleich zweier Texte beliebiger Länge (über SHA-256). */
export function gleicherText(a, b) {
  const x = createHash('sha256').update(String(a)).digest();
  const y = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(x, y);
}

/**
 * Moderation (ADR 0009): ein gemeinsames Passwort aus WG_ADMIN_PASSWORD, kein Konto.
 * Ohne Passwort ist Moderation aus. Der Signaturschlüssel hängt am Passwort: Wird es geändert,
 * verfallen alle Moderations-Sitzungen.
 */
export function createAuth({ dataDir, adminPassword, loginMaxAttempts = 10, loginWindowMs = 15 * 60 * 1000 }) {
  const moderation = typeof adminPassword === 'string' && adminPassword.length > 0;
  const secret = loadSecret(dataDir);
  const key = moderation ? `${secret}:${createHash('sha256').update(adminPassword).digest('hex')}` : secret;
  const fehlversuche = createLimiter({
    max: loginMaxAttempts,
    windowMs: loginWindowMs,
    message: 'Zu viele Anmeldeversuche. Bitte warte ein paar Minuten.',
  });

  function adminFromRequest(req) {
    if (!moderation) return false;
    return verifySessionToken(key, parseCookies(req.headers.cookie)[COOKIE_NAME]);
  }

  function register(router) {
    router.add('POST', '/api/auth/login', async (ctx) => {
      if (!moderation) throw new HttpError(404, 'Moderation ist hier nicht eingerichtet.');
      const ip = clientIp(ctx.req);
      const gesperrt = fehlversuche.blocked(ip);
      if (gesperrt) throw gesperrt;
      const body = await readJson(ctx.req);
      if (typeof body.password !== 'string' || !body.password) {
        throw new HttpError(400, 'Bitte das Passwort angeben.');
      }
      if (!gleicherText(body.password, adminPassword)) {
        fehlversuche.fail(ip);
        throw new HttpError(401, 'Das Passwort ist falsch.');
      }
      fehlversuche.reset(ip);
      sendJson(ctx.res, 200, { admin: true }, { 'Set-Cookie': cookieHeader(createSessionToken(key), SESSION_SECONDS) });
    });

    router.add('POST', '/api/auth/logout', (ctx) => {
      sendNoContent(ctx.res, { 'Set-Cookie': cookieHeader('', 0) });
    });

    router.add('GET', '/api/auth/me', (ctx) => {
      sendJson(ctx.res, 200, { admin: ctx.admin, moderation });
    });
  }

  return { adminFromRequest, register };
}
