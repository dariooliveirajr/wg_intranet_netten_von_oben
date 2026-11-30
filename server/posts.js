import { HttpError, readJson, sendJson, sendNoContent } from './router.js';
import { transaction } from './db.js';

export const PAGE_SIZE = 10;
const MAX_TAGS = 8;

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

function validate(body) {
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
  if (typeof body.published !== 'boolean') {
    throw new HttpError(400, 'Bitte angeben, ob der Beitrag veröffentlicht ist.');
  }
  return { title, text, tags, coverImage, published: body.published };
}

export function registerPosts(router, { db, auth }) {
  const BASE = 'SELECT p.*, u.name AS author FROM posts p JOIN users u ON u.id = p.author_id';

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
        published: r.published === 1,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
      if (withBody) o.body = r.body;
      return o;
    });
  }

  function uniqueSlug(title, exceptId = null) {
    const base = slugify(title);
    let slug = base;
    for (let n = 2; ; n++) {
      const hit = db.prepare('SELECT id FROM posts WHERE slug = ?').get(slug);
      if (!hit || hit.id === exceptId) return slug;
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

  function loadOwn(ctx) {
    const user = auth.requireUser(ctx);
    const id = parseId(ctx.params.id);
    const row = id === null ? null : getById(id);
    if (!row) throw new HttpError(404, 'Beitrag nicht gefunden.');
    if (row.author_id !== user.id) throw new HttpError(403, 'Du darfst nur eigene Beiträge ändern.');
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

  router.add('GET', '/api/my/posts', (ctx) => {
    const user = auth.requireUser(ctx);
    const rows = db.prepare(`${BASE} WHERE p.author_id = ? ORDER BY p.created_at DESC, p.id DESC`).all(user.id);
    sendJson(ctx.res, 200, serialize(rows));
  });

  router.add('GET', '/api/posts/:slug', (ctx) => {
    const row = db.prepare(`${BASE} WHERE p.slug = ?`).get(ctx.params.slug);
    if (!row || (row.published !== 1 && !(ctx.user && ctx.user.id === row.author_id))) {
      throw new HttpError(404, 'Beitrag nicht gefunden.');
    }
    sendJson(ctx.res, 200, serialize([row], true)[0]);
  });

  router.add('POST', '/api/posts', async (ctx) => {
    const user = auth.requireUser(ctx);
    const v = validate(await readJson(ctx.req));
    const now = new Date().toISOString();
    const id = transaction(db, () => {
      const r = db
        .prepare(
          `INSERT INTO posts (slug, title, body, excerpt, cover_image, published, author_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(uniqueSlug(v.title), v.title, v.text, makeExcerpt(v.text), v.coverImage, v.published ? 1 : 0, user.id, now, now);
      const pid = Number(r.lastInsertRowid);
      saveTags(pid, v.tags);
      return pid;
    });
    sendJson(ctx.res, 201, serialize([getById(id)], true)[0]);
  });

  router.add('PUT', '/api/posts/:id', async (ctx) => {
    const row = loadOwn(ctx);
    const v = validate(await readJson(ctx.req));
    transaction(db, () => {
      // Der Slug bleibt stabil, damit Links nicht brechen; nur bei geändertem Titel wird er neu gebildet.
      const slug = v.title === row.title ? row.slug : uniqueSlug(v.title, row.id);
      db.prepare(
        `UPDATE posts SET slug = ?, title = ?, body = ?, excerpt = ?, cover_image = ?, published = ?, updated_at = ? WHERE id = ?`,
      ).run(slug, v.title, v.text, makeExcerpt(v.text), v.coverImage, v.published ? 1 : 0, new Date().toISOString(), row.id);
      saveTags(row.id, v.tags);
    });
    sendJson(ctx.res, 200, serialize([getById(row.id)], true)[0]);
  });

  router.add('DELETE', '/api/posts/:id', (ctx) => {
    const row = loadOwn(ctx);
    transaction(db, () => {
      db.prepare('DELETE FROM posts WHERE id = ?').run(row.id);
      db.exec('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM post_tags)');
    });
    sendNoContent(ctx.res);
  });
}
