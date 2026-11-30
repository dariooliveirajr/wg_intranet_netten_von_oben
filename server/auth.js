import { randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { sendNoContent, sendJson } from './router.js';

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
 * Ohne Passwort ist Moderation aus.
 */
export function createAuth({ dataDir }) {
  const secret = loadSecret(dataDir);

  function adminFromRequest() {
    return false;
  }

  function register(router) {
    router.add('GET', '/api/auth/me', (ctx) => {
      sendJson(ctx.res, 200, { admin: false, moderation: false });
    });
    router.add('POST', '/api/auth/logout', (ctx) => {
      sendNoContent(ctx.res, { 'Set-Cookie': cookieHeader('', 0) });
    });
  }

  return { adminFromRequest, register, secret, parseCookies };
}
