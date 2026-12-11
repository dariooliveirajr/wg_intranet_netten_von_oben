import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpError, readJson, sendJson, sendNoContent } from './router.js';
import { transaction } from './db.js';
import { clientIp } from './limiter.js';

export const PAGE_SIZE = 10;
const MAX_TAGS = 8;
export const MAX_KOMMENTAR = 5000;

export function slugify(title) {
  const s = title
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return s || 'beitrag';
}

export function makeExcerpt(markdown, max = 200) {
  let t = String(markdown)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>\n]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, '')
    .replace(/^\s*([-*_]\s*){3,}$/gm, ' ')
    .replace(/(\*\*|__|\*|_|~~|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= max) return t;
  t = t.slice(0, max);
  const cut = t.lastIndexOf(' ');
  if (cut > max * 0.6) t = t.slice(0, cut);
  return t.replace(/[\s.,;:!?-]+$/, '') + '…';
}

export const MAX_AUTHOR = 40;

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

/** Neuer Bearbeitungstoken: 32 Zufallsbytes, base64url. */
export function newEditToken() {
  return randomBytes(32).toString('base64url');
}

/** Stimmt der Token mit dem gespeicherten Hash überein? Zeitkonstant; ohne Hash nie. */
export function tokenPasst(token, storedHash) {
  if (typeof token !== 'string' || !token || !storedHash) return false;
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(String(storedHash), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Frei gewählter Name (ADR 0009): Steuerzeichen raus, Leerraum zusammenfassen, 1 bis MAX_AUTHOR Zeichen. */
export function pruefeName(wert) {
  // eslint-disable-next-line no-control-regex
  const roh = typeof wert === 'string' ? wert.replace(/[\u0000-\u001f\u007f]+/g, ' ') : '';
  const name = roh.replace(/\s+/g, ' ').trim();
  if (name.length < 1 || name.length > MAX_AUTHOR) {
    throw new HttpError(400, `Der Name muss 1 bis ${MAX_AUTHOR} Zeichen lang sein.`);
  }
  return name;
}

function validate(body) {
  const authorName = pruefeName(body.authorName);
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (title.length < 1 || title.length > 120) {
    throw new HttpError(400, 'Der Titel muss 1 bis 120 Zeichen lang sein.');
  }
  const text = typeof body.body === 'string' ? body.body : '';
  if (text.trim().length < 1 || text.length > 50000) {
    throw new HttpError(400, 'Der Text muss 1 bis 50000 Zeichen lang sein.');
  }
  let tags = [];
  if (body.tags !== undefined && body.tags !== null) {
    if (!Array.isArray(body.tags) || body.tags.some((t) => typeof t !== 'string')) {
      throw new HttpError(400, 'Tags müssen eine Liste aus Texten sein.');
    }
    tags = [...new Set(body.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))];
    if (tags.length > MAX_TAGS) throw new HttpError(400, `Es sind höchstens ${MAX_TAGS} Tags erlaubt.`);
    if (tags.some((t) => t.length > 30)) throw new HttpError(400, 'Ein Tag darf höchstens 30 Zeichen lang sein.');
  }
  let coverImage = null;
  if (body.coverImage !== undefined && body.coverImage !== null && body.coverImage !== '') {
    if (typeof body.coverImage !== 'string' || !/^\/uploads\/[A-Za-z0-9._-]+$/.test(body.coverImage)) {
      throw new HttpError(400, 'Das Titelbild muss ein hochgeladenes Bild sein.');
    }
    coverImage = body.coverImage;
  }
  // Fokuspunkt nur mit Titelbild; ohne Angabe gilt die Bildmitte.
  let coverFocus = null;
  if (coverImage && body.coverFocus !== undefined && body.coverFocus !== null) {
    const f = body.coverFocus;
    const prozent = (v) => Number.isInteger(v) && v >= 0 && v <= 100;
    if (typeof f !== 'object' || Array.isArray(f) || !prozent(f.x) || !prozent(f.y)) {
      throw new HttpError(400, 'Der Bildausschnitt muss aus zwei ganzen Zahlen von 0 bis 100 bestehen.');
    }
    coverFocus = { x: f.x, y: f.y };
  }
  return { authorName, title, text, tags, coverImage, coverFocus };
}

/** Fokuspunkt aus einer Datenbankzeile: { x, y } in Prozent oder null (Bildmitte, auch bei alten Datenbanken). */
export function fokusAusZeile(r) {
  return r.cover_image && Number.isInteger(r.cover_focus_x) && Number.isInteger(r.cover_focus_y)
    ? { x: r.cover_focus_x, y: r.cover_focus_y }
    : null;
}

/** Kommentar unter einem Beitrag, wie ihn API und Export ausgeben (ohne Token-Hash). */
export const kommentarAusZeile = (c) => ({ id: c.id, author: c.author_name, body: c.body, createdAt: c.created_at });

export function registerPosts(router, { db, postLimiter }) {
  const BASE = `SELECT p.*, p.author_name AS author,
    (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id) AS comment_count FROM posts p`;

  function tagsFor(ids) {
    const map = new Map(ids.map((id) => [id, []]));
    if (!ids.length) return map;
    const rows = db
      .prepare(
        `SELECT pt.post_id, t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
         WHERE pt.post_id IN (${ids.map(() => '?').join(',')}) ORDER BY t.name`,
      )
      .all(...ids);
    for (const r of rows) map.get(r.post_id).push(r.name);
    return map;
  }

  function serialize(rows, withBody = false) {
    const tags = tagsFor(rows.map((r) => r.id));
    return rows.map((r) => {
      const o = {
        id: r.id,
        slug: r.slug,
        title: r.title,
        excerpt: r.excerpt,
        author: r.author,
        tags: tags.get(r.id),
        coverImage: r.cover_image,
        coverFocus: fokusAusZeile(r),
        commentCount: r.comment_count,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
      if (withBody) {
        o.body = r.body;
        o.comments = db.prepare('SELECT * FROM post_comments WHERE post_id = ? ORDER BY created_at, id').all(r.id).map(kommentarAusZeile);
      }
      return o;
    });
  }

  function uniqueSlug(title, exceptId = null) {
    const base = slugify(title);
    let slug = base;
    for (let n = 2; ; n++) {
      const hit = db.prepare('SELECT id FROM posts WHERE slug = ?').get(slug);
      if (hit) {
        if (hit.id === exceptId) return slug;
      } else {
        // Alte Slugs fremder Beiträge bleiben reserviert, sonst würden ihre Links auf den falschen Beitrag zeigen.
        const alt = db.prepare('SELECT post_id FROM slug_redirects WHERE old_slug = ?').get(slug);
        if (!alt || alt.post_id === exceptId) return slug;
      }
      slug = `${base}-${n}`;
    }
  }

  function saveTags(postId, tags) {
    db.prepare('DELETE FROM post_tags WHERE post_id = ?').run(postId);
    for (const t of tags) {
      db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)').run(t);
      const { id } = db.prepare('SELECT id FROM tags WHERE name = ?').get(t);
      db.prepare('INSERT INTO post_tags (post_id, tag_id) VALUES (?, ?)').run(postId, id);
    }
    db.exec('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM post_tags)');
  }

  const getById = (id) => db.prepare(`${BASE} WHERE p.id = ?`).get(id);
  const parseId = (s) => (/^\d+$/.test(s) ? Number(s) : null);

  /** Beitrag laden und prüfen, ob die Anfrage ändern darf: Moderation oder passender X-Edit-Token. */
  function ladeAenderbar(ctx) {
    const id = parseId(ctx.params.id);
    const row = id === null ? null : getById(id);
    if (!row) throw new HttpError(404, 'Beitrag nicht gefunden.');
    if (!ctx.admin && !tokenPasst(ctx.req.headers['x-edit-token'], row.edit_token_hash)) {
      throw new HttpError(403, 'Dafür fehlt Dir die Berechtigung. Nur die Person, die den Beitrag geschrieben hat, oder die Moderation darf ihn ändern.');
    }
    return row;
  }

  router.add('GET', '/api/posts', (ctx) => {
    const page = Math.max(1, parseInt(ctx.url.searchParams.get('page') || '1', 10) || 1);
    const q = (ctx.url.searchParams.get('q') || '').trim().slice(0, 100);
    const tag = (ctx.url.searchParams.get('tag') || '').trim().toLowerCase();
    const where = ['p.published = 1'];
    const args = [];
    if (q) {
      const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      where.push(`(p.title LIKE ? ESCAPE '\\' OR p.body LIKE ? ESCAPE '\\')`);
      args.push(like, like);
    }
    if (tag) {
      where.push(
        'p.id IN (SELECT pt.post_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.name = ?)',
      );
      args.push(tag);
    }
    const w = where.join(' AND ');
    const total = db.prepare(`SELECT COUNT(*) AS n FROM posts p WHERE ${w}`).get(...args).n;
    const rows = db
      .prepare(`${BASE} WHERE ${w} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`)
      .all(...args, PAGE_SIZE, (page - 1) * PAGE_SIZE);
    sendJson(ctx.res, 200, { posts: serialize(rows), total, page, pageSize: PAGE_SIZE });
  });

  router.add('GET', '/api/posts/:slug', (ctx) => {
    const row = db.prepare(`${BASE} WHERE p.slug = ? AND p.published = 1`).get(ctx.params.slug);
    if (!row) {
      const alt = db
        .prepare('SELECT p.slug FROM slug_redirects r JOIN posts p ON p.id = r.post_id WHERE r.old_slug = ? AND p.published = 1')
        .get(ctx.params.slug);
      if (alt) return sendJson(ctx.res, 200, { redirectTo: alt.slug });
      throw new HttpError(404, 'Beitrag nicht gefunden.');
    }
    sendJson(ctx.res, 200, serialize([row], true)[0]);
  });

  router.add('POST', '/api/posts', async (ctx) => {
    postLimiter.hit(clientIp(ctx.req));
    const v = validate(await readJson(ctx.req));
    const editToken = newEditToken();
    const now = new Date().toISOString();
    const id = transaction(db, () => {
      const r = db
        .prepare(
          `INSERT INTO posts (slug, title, body, excerpt, cover_image, cover_focus_x, cover_focus_y, published, author_name, edit_token_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
        )
        .run(uniqueSlug(v.title), v.title, v.text, makeExcerpt(v.text), v.coverImage, v.coverFocus?.x ?? null, v.coverFocus?.y ?? null,
          v.authorName, hashToken(editToken), now, now);
      const pid = Number(r.lastInsertRowid);
      saveTags(pid, v.tags);
      return pid;
    });
    sendJson(ctx.res, 201, { ...serialize([getById(id)], true)[0], editToken });
  });

  router.add('PUT', '/api/posts/:id', async (ctx) => {
    const row = ladeAenderbar(ctx);
    const v = validate(await readJson(ctx.req));
    transaction(db, () => {
      // Der Slug bleibt stabil, damit Links nicht brechen; nur bei geändertem Titel wird er neu gebildet.
      const slug = v.title === row.title ? row.slug : uniqueSlug(v.title, row.id);
      if (slug !== row.slug) {
        // Alten Link merken (ADR 0009); der neue Slug ist kein Alt-Slug mehr.
        db.prepare('INSERT OR REPLACE INTO slug_redirects (old_slug, post_id) VALUES (?, ?)').run(row.slug, row.id);
        db.prepare('DELETE FROM slug_redirects WHERE old_slug = ?').run(slug);
      }
      db.prepare(
        `UPDATE posts SET slug = ?, title = ?, body = ?, excerpt = ?, cover_image = ?, cover_focus_x = ?, cover_focus_y = ?, author_name = ?, updated_at = ? WHERE id = ?`,
      ).run(slug, v.title, v.text, makeExcerpt(v.text), v.coverImage, v.coverFocus?.x ?? null, v.coverFocus?.y ?? null,
        v.authorName, new Date().toISOString(), row.id);
      saveTags(row.id, v.tags);
    });
    sendJson(ctx.res, 200, serialize([getById(row.id)], true)[0]);
  });

  /** Veröffentlichten Beitrag zur ID laden, für Kommentare; jede Person darf kommentieren. */
  function ladeZumKommentieren(ctx) {
    const id = parseId(ctx.params.id);
    const row = id === null ? null : db.prepare(`${BASE} WHERE p.id = ? AND p.published = 1`).get(id);
    if (!row) throw new HttpError(404, 'Beitrag nicht gefunden.');
    return row;
  }

  router.add('POST', '/api/posts/:id/comments', async (ctx) => {
    const row = ladeZumKommentieren(ctx);
    postLimiter.hit(clientIp(ctx.req));
    const body = await readJson(ctx.req);
    const authorName = pruefeName(body.authorName);
    const text = typeof body.body === 'string' ? body.body : '';
    if (text.trim().length < 1 || text.length > MAX_KOMMENTAR) {
      throw new HttpError(400, `Der Kommentar muss 1 bis ${MAX_KOMMENTAR} Zeichen lang sein.`);
    }
    const editToken = newEditToken();
    const r = db
      .prepare('INSERT INTO post_comments (post_id, author_name, body, edit_token_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(row.id, authorName, text, hashToken(editToken), new Date().toISOString());
    const c = db.prepare('SELECT * FROM post_comments WHERE id = ?').get(Number(r.lastInsertRowid));
    sendJson(ctx.res, 201, { ...kommentarAusZeile(c), editToken });
  });

  router.add('DELETE', '/api/posts/:id/comments/:cid', (ctx) => {
    const row = ladeZumKommentieren(ctx);
    const cid = parseId(ctx.params.cid);
    const c = cid === null ? null : db.prepare('SELECT * FROM post_comments WHERE id = ? AND post_id = ?').get(cid, row.id);
    if (!c) throw new HttpError(404, 'Kommentar nicht gefunden.');
    if (!ctx.admin && !tokenPasst(ctx.req.headers['x-edit-token'], c.edit_token_hash)) {
      throw new HttpError(403, 'Das darf nur die Person, die den Kommentar geschrieben hat, oder die Moderation.');
    }
    db.prepare('DELETE FROM post_comments WHERE id = ?').run(c.id);
    sendNoContent(ctx.res);
  });

  router.add('DELETE', '/api/posts/:id', (ctx) => {
    const row = ladeAenderbar(ctx);
    transaction(db, () => {
      db.prepare('DELETE FROM posts WHERE id = ?').run(row.id);
      db.exec('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM post_tags)');
    });
    sendNoContent(ctx.res);
  });
}
