import { createReadStream, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function fileStat(p) {
  try {
    const st = statSync(p);
    return st.isFile() ? st : null;
  } catch {
    return null;
  }
}

function send(ctx, file, st) {
  const ext = extname(file).toLowerCase();
  const hashed = /[-.][A-Za-z0-9_]{8,}\.[a-z0-9]+$/.test(file) && ext !== '.html';
  ctx.res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': st.size,
    'Cache-Control':
      ext === '.html'
        ? 'no-cache'
        : hashed
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
  });
  if (ctx.req.method === 'HEAD') ctx.res.end();
  else createReadStream(file).pipe(ctx.res);
}

export function createStatic(webDir) {
  const root = resolve(webDir);

  /** Gibt true zurück, wenn die Anfrage beantwortet wurde. */
  return function serve(ctx) {
    let rel;
    try {
      rel = decodeURIComponent(ctx.url.pathname);
    } catch {
      return notFound(ctx);
    }
    if (rel.includes('\0') || rel.includes('\\')) return notFound(ctx);
    const target = resolve(join(root, rel));
    if (target !== root && !target.startsWith(root + sep)) return notFound(ctx);

    const st = fileStat(target);
    if (st) {
      send(ctx, target, st);
      return true;
    }
    // Pfade mit Dateiendung, die es nicht gibt, sind 404; alles andere ist eine SPA-Route.
    if (extname(rel)) return notFound(ctx);
    const index = join(root, 'index.html');
    const ist = fileStat(index);
    if (!ist) return notFound(ctx);
    send(ctx, index, ist);
    return true;
  };
}

function notFound(ctx) {
  const body = JSON.stringify({ error: 'Nicht gefunden.' });
  ctx.res.writeHead(404, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  ctx.res.end(body);
  return true;
}
