import { randomBytes, scrypt, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { HttpError, readJson, sendJson, sendNoContent } from './router.js';

export const COOKIE_NAME = 'wg_session';
export const SESSION_SECONDS = 14 * 24 * 60 * 60;
const KEYLEN = 64;

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEYLEN);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function scryptAsync(password, salt) {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, KEYLEN, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

const DUMMY_HASH = hashPassword('dummy-passwort-fuer-gleiche-laufzeit');

export async function verifyPassword(password, stored) {
  const [kind, saltB64, hashB64] = String(stored).split('$');
  if (kind !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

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

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 10) {
    return 'Das Passwort muss mindestens 10 Zeichen lang sein.';
  }
  return null;
}

export function validateUserName(name) {
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 40) {
    return 'Der Name muss 2 bis 40 Zeichen lang sein.';
  }
  return null;
}

/** Legt einen Nutzer an oder setzt sein Passwort neu. Gibt 'created' oder 'updated' zurück. */
export function upsertUser(db, name, password) {
  const n = name.trim();
  const existing = db.prepare('SELECT id FROM users WHERE name = ?').get(n);
  const hash = hashPassword(password);
  if (existing) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, existing.id);
    return 'updated';
  }
  db.prepare('INSERT INTO users (name, password_hash, created_at) VALUES (?, ?, ?)').run(
    n,
    hash,
    new Date().toISOString(),
  );
  return 'created';
}

function sign(secret, payload) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function createSessionToken(secret, userId, now = Date.now()) {
  const payload = `${userId}.${Math.floor(now / 1000) + SESSION_SECONDS}`;
  return `${payload}.${sign(secret, payload)}`;
}

export function verifySessionToken(secret, token, now = Date.now()) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const payload = `${parts[0]}.${parts[1]}`;
  const given = Buffer.from(parts[2]);
  const want = Buffer.from(sign(secret, payload));
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  if (!/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) return null;
  if (Number(parts[1]) * 1000 < now) return null;
  return Number(parts[0]);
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

export function createAuth({ db, dataDir, loginMaxAttempts = 10, loginWindowMs = 15 * 60 * 1000 }) {
  const secret = loadSecret(dataDir);
  const attempts = new Map(); // ip -> { count, resetAt }

  function limited(ip, now) {
    const a = attempts.get(ip);
    if (!a || a.resetAt < now) {
      attempts.delete(ip);
      return false;
    }
    return a.count >= loginMaxAttempts;
  }
  function fail(ip, now) {
    const a = attempts.get(ip);
    if (!a || a.resetAt < now) attempts.set(ip, { count: 1, resetAt: now + loginWindowMs });
    else a.count++;
  }

  function userFromRequest(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    const id = verifySessionToken(secret, token);
    if (id === null) return null;
    const u = db.prepare('SELECT id, name FROM users WHERE id = ?').get(id);
    return u ? { id: u.id, name: u.name } : null;
  }

  function requireUser(ctx) {
    if (!ctx.user) throw new HttpError(401, 'Bitte melde dich an.');
    return ctx.user;
  }

  function register(router) {
    router.add('POST', '/api/auth/login', async (ctx) => {
      const ip = ctx.req.socket.remoteAddress || 'unbekannt';
      const now = Date.now();
      if (limited(ip, now)) {
        throw new HttpError(429, 'Zu viele Anmeldeversuche. Bitte warte ein paar Minuten.');
      }
      const body = await readJson(ctx.req);
      if (typeof body.name !== 'string' || typeof body.password !== 'string' || !body.name.trim() || !body.password) {
        throw new HttpError(400, 'Bitte Name und Passwort angeben.');
      }
      const row = db.prepare('SELECT id, name, password_hash FROM users WHERE name = ?').get(body.name.trim());
      const ok = await verifyPassword(body.password, row ? row.password_hash : DUMMY_HASH);
      if (!row || !ok) {
        fail(ip, now);
        throw new HttpError(401, 'Name oder Passwort ist falsch.');
      }
      attempts.delete(ip);
      sendJson(
        ctx.res,
        200,
        { user: { id: row.id, name: row.name } },
        { 'Set-Cookie': cookieHeader(createSessionToken(secret, row.id), SESSION_SECONDS) },
      );
    });

    router.add('POST', '/api/auth/logout', (ctx) => {
      requireUser(ctx);
      sendNoContent(ctx.res, { 'Set-Cookie': cookieHeader('', 0) });
    });

    router.add('GET', '/api/auth/me', (ctx) => {
      sendJson(ctx.res, 200, { user: ctx.user });
    });
  }

  return { userFromRequest, requireUser, register };
}
