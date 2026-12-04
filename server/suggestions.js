// Vorschläge (ADR 0011): wie Issues. Alle dürfen vorschlagen, abstimmen und diskutieren, ohne Konto.
import { HttpError, readJson, sendJson, sendNoContent } from './router.js';
import { transaction } from './db.js';
import { clientIp } from './limiter.js';
import { hashToken, newEditToken, pruefeName, tokenPasst } from './posts.js';

export const SUGGESTION_PAGE_SIZE = 20;
export const STATUS = ['offen', 'geplant', 'erledigt', 'abgelehnt'];
/** Offen sind Vorschläge, über die noch entschieden oder an denen gearbeitet wird. */
export const OFFENE_STATUS = ['offen', 'geplant'];
const SORTIERUNGEN = {
  beliebt: 'votes DESC, s.created_at DESC, s.id DESC',
  neu: 's.created_at DESC, s.id DESC',
  diskutiert: 'comment_count DESC, s.created_at DESC, s.id DESC',
};
const MAX_TITEL = 120;
const MAX_TEXT = 20000;
const MAX_KOMMENTAR = 5000;

/** Die anonyme Stimmkennung des Browsers (Header X-Voter-Id): Zufallstext, nur als Hash gespeichert. */
export function voterHash(req) {
  const id = req.headers['x-voter-id'];
  return typeof id === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(id) ? hashToken(`voter:${id}`) : null;
}

function pruefeText(wert, { name, min = 1, max }) {
  const text = typeof wert === 'string' ? wert : '';
  if (text.trim().length < min || text.length > max) {
    throw new HttpError(400, `${name} muss ${min} bis ${max} Zeichen lang sein.`);
  }
  return text;
}

function validateSuggestion(body) {
  return {
    authorName: pruefeName(body.authorName),
    title: pruefeText(typeof body.title === 'string' ? body.title.trim() : '', { name: 'Der Titel', max: MAX_TITEL }),
    text: pruefeText(body.body ?? '', { name: 'Die Beschreibung', min: 0, max: MAX_TEXT }),
  };
}

export function registerSuggestions(router, { db, postLimiter, voteLimiter }) {
  const SELECT = `
    SELECT s.*,
      (SELECT COUNT(*) FROM suggestion_votes v WHERE v.suggestion_id = s.id) AS votes,
      (SELECT COUNT(*) FROM suggestion_comments c WHERE c.suggestion_id = s.id AND c.kind = 'kommentar') AS comment_count,
      EXISTS (SELECT 1 FROM suggestion_votes v WHERE v.suggestion_id = s.id AND v.voter_hash = ?) AS voted
    FROM suggestions s`;

  const serialize = (r, withBody = false) => {
    const o = {
      id: r.id,
      title: r.title,
      author: r.author_name,
      status: r.status,
      votes: r.votes,
      commentCount: r.comment_count,
      voted: !!r.voted,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
    if (withBody) o.body = r.body;
    return o;
  };
  const serializeComment = (c) => ({
    id: c.id, kind: c.kind, author: c.author_name, body: c.body, createdAt: c.created_at,
  });

  const parseId = (s) => (/^\d+$/.test(s) ? Number(s) : null);
  const getRow = (id, voter = null) => db.prepare(`${SELECT} WHERE s.id = ?`).get(voter ?? '', id);

  function ladeVorschlag(ctx) {
    const id = parseId(ctx.params.id);
    const row = id === null ? null : getRow(id, voterHash(ctx.req));
    if (!row) throw new HttpError(404, 'Vorschlag nicht gefunden.');
    return row;
  }

  /** Ändern dürfen die Person mit dem Bearbeitungstoken und die Moderation. */
  function darfAendern(ctx, hash) {
    return ctx.admin || tokenPasst(ctx.req.headers['x-edit-token'], hash);
  }
  function ladeAenderbar(ctx) {
    const row = ladeVorschlag(ctx);
    if (!darfAendern(ctx, row.edit_token_hash)) {
      throw new HttpError(403, 'Das darf nur die Person, die den Vorschlag gemacht hat, oder die Moderation.');
    }
    return row;
  }

  function detail(ctx, id) {
    const row = getRow(id, voterHash(ctx.req));
    const comments = db
      .prepare('SELECT * FROM suggestion_comments WHERE suggestion_id = ? ORDER BY created_at, id')
      .all(id)
      .map(serializeComment);
    return { ...serialize(row, true), comments };
  }

  router.add('GET', '/api/suggestions', (ctx) => {
    const sp = ctx.url.searchParams;
    const page = Math.max(1, parseInt(sp.get('page') || '1', 10) || 1);
    const zustand = ['offen', 'geschlossen', 'alle'].includes(sp.get('zustand')) ? sp.get('zustand') : 'offen';
    const sort = Object.hasOwn(SORTIERUNGEN, sp.get('sort') || '') ? sp.get('sort') : 'beliebt';
    const q = (sp.get('q') || '').trim().slice(0, 100);

    const where = [];
    const args = [];
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      where.push(`(s.title LIKE ? ESCAPE '\\' OR s.body LIKE ? ESCAPE '\\')`);
      args.push(like, like);
    }
    // Zähler für die Reiter (Offen / Geschlossen) beachten die Suche, aber nicht den Reiter selbst.
    const basis = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const counts = db
      .prepare(`SELECT s.status, COUNT(*) AS n FROM suggestions s ${basis} GROUP BY s.status`)
      .all(...args);
    const offen = counts.filter((c) => OFFENE_STATUS.includes(c.status)).reduce((a, c) => a + c.n, 0);
    const alle = counts.reduce((a, c) => a + c.n, 0);

    const ph = OFFENE_STATUS.map(() => '?').join(',');
    if (zustand === 'offen') { where.push(`s.status IN (${ph})`); args.push(...OFFENE_STATUS); }
    if (zustand === 'geschlossen') { where.push(`s.status NOT IN (${ph})`); args.push(...OFFENE_STATUS); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = db.prepare(`SELECT COUNT(*) AS n FROM suggestions s ${w}`).get(...args).n;
    const rows = db
      .prepare(`${SELECT} ${w} ORDER BY ${SORTIERUNGEN[sort]} LIMIT ? OFFSET ?`)
      .all(voterHash(ctx.req) ?? '', ...args, SUGGESTION_PAGE_SIZE, (page - 1) * SUGGESTION_PAGE_SIZE);
    sendJson(ctx.res, 200, {
      suggestions: rows.map((r) => serialize(r)),
      total, page, pageSize: SUGGESTION_PAGE_SIZE, zustand, sort,
      counts: { offen, geschlossen: alle - offen, alle },
    });
  });

  router.add('GET', '/api/suggestions/:id', (ctx) => {
    const row = ladeVorschlag(ctx);
    sendJson(ctx.res, 200, detail(ctx, row.id));
  });

  router.add('POST', '/api/suggestions', async (ctx) => {
    postLimiter.hit(clientIp(ctx.req));
    const v = validateSuggestion(await readJson(ctx.req));
    const editToken = newEditToken();
    const now = new Date().toISOString();
    const voter = voterHash(ctx.req);
    const id = transaction(db, () => {
      const r = db
        .prepare(`INSERT INTO suggestions (title, body, author_name, edit_token_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(v.title, v.text, v.authorName, hashToken(editToken), now, now);
      const sid = Number(r.lastInsertRowid);
      // Wer etwas vorschlägt, ist dafür: die erste Stimme kommt automatisch (wie ein 👍 auf das eigene Issue).
      if (voter) db.prepare('INSERT INTO suggestion_votes (suggestion_id, voter_hash, created_at) VALUES (?, ?, ?)').run(sid, voter, now);
      return sid;
    });
    sendJson(ctx.res, 201, { ...detail(ctx, id), editToken });
  });

  router.add('PUT', '/api/suggestions/:id', async (ctx) => {
    const row = ladeAenderbar(ctx);
    const v = validateSuggestion(await readJson(ctx.req));
    db.prepare('UPDATE suggestions SET title = ?, body = ?, author_name = ?, updated_at = ? WHERE id = ?')
      .run(v.title, v.text, v.authorName, new Date().toISOString(), row.id);
    sendJson(ctx.res, 200, detail(ctx, row.id));
  });

  router.add('DELETE', '/api/suggestions/:id', (ctx) => {
    const row = ladeAenderbar(ctx);
    db.prepare('DELETE FROM suggestions WHERE id = ?').run(row.id);
    sendNoContent(ctx.res);
  });

  // Status setzen: Die Änderung erscheint als Eintrag in der Diskussion, damit nachvollziehbar bleibt, wer was entschieden hat.
  router.add('PUT', '/api/suggestions/:id/status', async (ctx) => {
    const row = ladeAenderbar(ctx);
    const body = await readJson(ctx.req);
    if (!STATUS.includes(body.status)) {
      throw new HttpError(400, `Der Status muss einer von ${STATUS.join(', ')} sein.`);
    }
    if (body.status !== row.status) {
      const name = ctx.admin && !tokenPasst(ctx.req.headers['x-edit-token'], row.edit_token_hash) ? 'Moderation' : row.author_name;
      const now = new Date().toISOString();
      transaction(db, () => {
        db.prepare('UPDATE suggestions SET status = ?, updated_at = ? WHERE id = ?').run(body.status, now, row.id);
        db.prepare(`INSERT INTO suggestion_comments (suggestion_id, kind, author_name, body, created_at) VALUES (?, 'status', ?, ?, ?)`)
          .run(row.id, name, body.status, now);
      });
    }
    sendJson(ctx.res, 200, detail(ctx, row.id));
  });

  // Abstimmen: eine Stimme pro Browser (X-Voter-Id). PUT setzt, DELETE nimmt zurück; beides ist idempotent.
  function stimme(ctx, dafuer) {
    const row = ladeVorschlag(ctx);
    const voter = voterHash(ctx.req);
    if (!voter) throw new HttpError(400, 'Zum Abstimmen fehlt die Stimmkennung des Browsers.');
    voteLimiter.hit(clientIp(ctx.req));
    if (dafuer) {
      db.prepare('INSERT OR IGNORE INTO suggestion_votes (suggestion_id, voter_hash, created_at) VALUES (?, ?, ?)')
        .run(row.id, voter, new Date().toISOString());
    } else {
      db.prepare('DELETE FROM suggestion_votes WHERE suggestion_id = ? AND voter_hash = ?').run(row.id, voter);
    }
    const r = getRow(row.id, voter);
    sendJson(ctx.res, 200, { id: r.id, votes: r.votes, voted: !!r.voted });
  }
  router.add('PUT', '/api/suggestions/:id/vote', (ctx) => stimme(ctx, true));
  router.add('DELETE', '/api/suggestions/:id/vote', (ctx) => stimme(ctx, false));

  router.add('POST', '/api/suggestions/:id/comments', async (ctx) => {
    const row = ladeVorschlag(ctx);
    postLimiter.hit(clientIp(ctx.req));
    const body = await readJson(ctx.req);
    const authorName = pruefeName(body.authorName);
    const text = pruefeText(body.body, { name: 'Der Kommentar', max: MAX_KOMMENTAR });
    const editToken = newEditToken();
    const r = db
      .prepare(`INSERT INTO suggestion_comments (suggestion_id, kind, author_name, body, edit_token_hash, created_at) VALUES (?, 'kommentar', ?, ?, ?, ?)`)
      .run(row.id, authorName, text, hashToken(editToken), new Date().toISOString());
    const c = db.prepare('SELECT * FROM suggestion_comments WHERE id = ?').get(Number(r.lastInsertRowid));
    sendJson(ctx.res, 201, { ...serializeComment(c), editToken });
  });

  router.add('DELETE', '/api/suggestions/:id/comments/:cid', (ctx) => {
    const row = ladeVorschlag(ctx);
    const cid = parseId(ctx.params.cid);
    const c = cid === null ? null : db.prepare('SELECT * FROM suggestion_comments WHERE id = ? AND suggestion_id = ?').get(cid, row.id);
    if (!c) throw new HttpError(404, 'Kommentar nicht gefunden.');
    // Status-Einträge gehören zur Geschichte des Vorschlags; nur die Moderation darf sie entfernen.
    if (!(ctx.admin || (c.kind === 'kommentar' && tokenPasst(ctx.req.headers['x-edit-token'], c.edit_token_hash)))) {
      throw new HttpError(403, 'Das darf nur die Person, die den Kommentar geschrieben hat, oder die Moderation.');
    }
    db.prepare('DELETE FROM suggestion_comments WHERE id = ?').run(c.id);
    sendNoContent(ctx.res);
  });
}
