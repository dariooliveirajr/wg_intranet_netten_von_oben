import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { createApp } from './app.js';
import { upsertUser } from './auth.js';

export const PASSWORD = 'geheimes-passwort-1';

export async function startInstance(opts = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'wg-test-'));
  const webDir = join(dataDir, 'web-dist');
  if (opts.web !== false) {
    mkdirSync(join(webDir, 'assets'), { recursive: true });
    writeFileSync(join(webDir, 'index.html'), '<!doctype html><title>WG</title>');
    writeFileSync(join(webDir, 'assets', 'app-ABCD1234.js'), 'console.log(1)');
    writeFileSync(join(webDir, 'style.css'), 'body{}');
  }
  const server = createApp({ dataDir: join(dataDir, 'data'), webDir, ...opts.app });
  for (const name of opts.users ?? ['anna', 'ben']) upsertUser(server.db, name, PASSWORD);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  async function req(method, path, { body, cookie, headers = {}, raw } = {}) {
    const h = { ...headers };
    if (cookie) h.cookie = cookie;
    let payload = raw;
    if (body !== undefined) {
      h['content-type'] ??= 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + path, { method, headers: h, body: payload });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: res.status, headers: res.headers, text, json };
  }

  async function login(name = 'anna', password = PASSWORD) {
    const r = await req('POST', '/api/auth/login', { body: { name, password } });
    const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    return { ...r, cookie };
  }

  /** Rohe Anfrage ohne URL-Normalisierung (für Pfad-Traversal). */
  function rawGet(path) {
    return new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port, path, method: 'GET' }, (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => resolve({ status: res.statusCode, text: data, headers: res.headers }));
      });
      r.on('error', reject);
      r.end();
    });
  }

  async function close() {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    rmSync(dataDir, { recursive: true, force: true });
  }

  return { server, base, req, login, rawGet, close, dataDir };
}

export const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082', 'hex'),
]);
