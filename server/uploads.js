import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, createReadStream, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { HttpError, contentType, readBody, sendJson } from './router.js';
import { clientIp } from './limiter.js';

export const UPLOAD_LIMIT = 5 * 1024 * 1024;
export const DIR_LIMIT_STANDARD = 500 * 1024 * 1024;

const TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MIME_BY_EXT = Object.fromEntries(Object.entries(TYPES).map(([m, e]) => [e, m]));

/** Erkennt den Bildtyp an den Magic Bytes; null, wenn unbekannt. */
export function sniffImage(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString('latin1'))) return 'image/gif';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buf.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function dirSize(dir) {
  let sum = 0;
  for (const f of readdirSync(dir)) {
    try {
      sum += statSync(join(dir, f)).size;
    } catch {
      // Datei verschwunden: ignorieren
    }
  }
  return sum;
}

export function registerUploads(router, { dataDir, uploadLimiter, dirMaxBytes = DIR_LIMIT_STANDARD }) {
  const dir = join(dataDir, 'uploads');
  mkdirSync(dir, { recursive: true });
  let belegt = dirSize(dir);
  const voll = () => new HttpError(507, 'Der Speicher für Bilder ist voll. Sag bitte in der WG Bescheid, damit aufgeräumt wird.');

  router.add('POST', '/api/uploads', async (ctx) => {
    uploadLimiter.hit(clientIp(ctx.req));
    const declared = contentType(ctx.req);
    if (!TYPES[declared]) {
      throw new HttpError(415, 'Nur JPEG, PNG, WebP und GIF sind erlaubt.');
    }
    if (belegt >= dirMaxBytes) throw voll();
    const buf = await readBody(ctx.req, UPLOAD_LIMIT);
    if (buf.length === 0) throw new HttpError(400, 'Die Datei ist leer.');
    const real = sniffImage(buf);
    if (!real || real !== declared) {
      throw new HttpError(400, 'Der Dateiinhalt passt nicht zum angegebenen Bildtyp.');
    }
    if (belegt + buf.length > dirMaxBytes) throw voll();
    const name = `${randomBytes(16).toString('hex')}.${TYPES[real]}`;
    writeFileSync(join(dir, name), buf, { flag: 'wx' });
    belegt += buf.length;
    sendJson(ctx.res, 201, { url: `/uploads/${name}` });
  });

  /** Liefert /uploads/<name> aus; gibt false zurück, wenn der Pfad nicht passt. */
  function serve(ctx) {
    const m = /^\/uploads\/([a-f0-9]{32})\.(jpg|png|webp|gif)$/.exec(ctx.url.pathname);
    if (!m) return false;
    const file = join(dir, `${m[1]}.${m[2]}`);
    let st;
    try {
      st = statSync(file);
    } catch {
      return false;
    }
    ctx.res.writeHead(200, {
      'Content-Type': MIME_BY_EXT[m[2]],
      'Content-Length': st.size,
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    if (ctx.req.method === 'HEAD') ctx.res.end();
    else createReadStream(file).pipe(ctx.res);
    return true;
  }

  return { serve };
}
