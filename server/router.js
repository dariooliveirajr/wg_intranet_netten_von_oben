export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createRouter() {
  const routes = [];
  return {
    add(method, pattern, handler) {
      routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
    },
    /** Liefert { handler, params } oder { methodNotAllowed: true } oder null. */
    match(method, pathname) {
      const segs = pathname.split('/').filter(Boolean);
      let pathMatched = false;
      for (const r of routes) {
        if (r.parts.length !== segs.length) continue;
        const params = {};
        let ok = true;
        for (let i = 0; i < segs.length; i++) {
          if (r.parts[i].startsWith(':')) {
            try {
              params[r.parts[i].slice(1)] = decodeURIComponent(segs[i]);
            } catch {
              ok = false;
              break;
            }
          } else if (r.parts[i] !== segs[i]) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        pathMatched = true;
        if (r.method === method || (method === 'HEAD' && r.method === 'GET')) {
          return { handler: r.handler, params };
        }
      }
      return pathMatched ? { methodNotAllowed: true } : null;
    },
  };
}

export function sendJson(res, status, data, headers = {}) {
  const body = data === undefined ? '' : JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

export function sendNoContent(res, headers = {}) {
  res.writeHead(204, { 'Cache-Control': 'no-store', ...headers });
  res.end();
}

/** Liest den Body; bei Überschreitung wird er verworfen und 413 geworfen. */
export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let chunks = [];
    let over = Number(req.headers['content-length']) > limit;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        over = true;
        chunks = [];
        if (size > limit * 20) req.destroy();
      } else if (!over) {
        chunks.push(chunk);
      }
    });
    req.on('end', () =>
      over ? reject(new HttpError(413, 'Die Anfrage ist zu groß.')) : resolve(Buffer.concat(chunks)),
    );
    req.on('error', reject);
    req.on('close', () => {
      if (!req.complete) reject(new HttpError(400, 'Anfrage abgebrochen.'));
    });
  });
}

export function contentType(req) {
  return String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

export const JSON_LIMIT = 1024 * 1024;

export async function readJson(req) {
  if (contentType(req) !== 'application/json') {
    throw new HttpError(415, 'Content-Type muss application/json sein.');
  }
  const buf = await readBody(req, JSON_LIMIT);
  try {
    const data = JSON.parse(buf.toString('utf8'));
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new HttpError(400, 'Ungültiges JSON.');
  }
}
