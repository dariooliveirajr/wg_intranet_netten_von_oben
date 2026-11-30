import { HttpError } from './router.js';

/**
 * Einfaches Fenster-Limit pro Schlüssel (meist die IP). Zählt im Speicher, ein Neustart setzt es zurück.
 * `max` <= 0 schaltet das Limit ab.
 */
export function createLimiter({ max, windowMs, message }) {
  const eintraege = new Map(); // schluessel -> { count, resetAt }
  let letzteAufraeumung = 0;

  function aufraeumen(now) {
    if (now - letzteAufraeumung < windowMs) return;
    letzteAufraeumung = now;
    for (const [k, v] of eintraege) if (v.resetAt <= now) eintraege.delete(k);
  }

  function aktuell(key, now) {
    const e = eintraege.get(key);
    if (!e || e.resetAt <= now) {
      eintraege.delete(key);
      return null;
    }
    return e;
  }

  return {
    /** Zählt einen Versuch und wirft 429, wenn das Limit erreicht ist. */
    hit(key, now = Date.now()) {
      if (!(max > 0)) return;
      aufraeumen(now);
      const e = aktuell(key, now);
      if (!e) {
        eintraege.set(key, { count: 1, resetAt: now + windowMs });
        return;
      }
      if (e.count >= max) throw limitFehler(message, e.resetAt, now);
      e.count++;
    },
    /** Ist das Limit erreicht? (ohne zu zählen, für Fehlversuch-Limits wie beim Login) */
    blocked(key, now = Date.now()) {
      if (!(max > 0)) return null;
      const e = aktuell(key, now);
      return e && e.count >= max ? limitFehler(message, e.resetAt, now) : null;
    },
    /** Zählt einen Fehlversuch. */
    fail(key, now = Date.now()) {
      if (!(max > 0)) return;
      aufraeumen(now);
      const e = aktuell(key, now);
      if (!e) eintraege.set(key, { count: 1, resetAt: now + windowMs });
      else e.count++;
    },
    reset(key) {
      eintraege.delete(key);
    },
  };
}

function limitFehler(message, resetAt, now) {
  const err = new HttpError(429, message);
  err.headers = { 'Retry-After': String(Math.max(1, Math.ceil((resetAt - now) / 1000))) };
  return err;
}

export function clientIp(req) {
  return req.socket.remoteAddress || 'unbekannt';
}
