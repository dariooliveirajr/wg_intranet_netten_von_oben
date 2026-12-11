import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startInstance, PNG } from './testutil.js';
import { exportSnapshot } from './export.js';
import { ohneStandort } from './metadaten.js';

/** Kleines JPEG mit EXIF: Orientation = 6 und ein GPS-IFD mit Breitengrad 50° 56' 22" (Köln). */
export function jpegMitGps() {
  const t = Buffer.alloc(100);
  t.write('II', 0, 'latin1'); t.writeUInt16LE(42, 2); t.writeUInt32LE(8, 4);
  t.writeUInt16LE(2, 8);                                                     // IFD0: 2 Einträge
  t.writeUInt16LE(0x0112, 10); t.writeUInt16LE(3, 12); t.writeUInt32LE(1, 14); t.writeUInt16LE(6, 18); // Orientation
  t.writeUInt16LE(0x8825, 22); t.writeUInt16LE(4, 24); t.writeUInt32LE(1, 26); t.writeUInt32LE(38, 30); // GPS-IFD bei 38
  t.writeUInt32LE(0, 34);
  t.writeUInt16LE(1, 38);                                                    // GPS-IFD: 1 Eintrag
  t.writeUInt16LE(2, 40); t.writeUInt16LE(5, 42); t.writeUInt32LE(3, 44); t.writeUInt32LE(56, 48); // GPSLatitude, 3 RATIONAL bei 56
  t.writeUInt32LE(0, 52);
  [50, 1, 56, 1, 22, 1].forEach((v, i) => t.writeUInt32LE(v, 56 + i * 4));
  const exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([(exif.length + 2) >> 8, (exif.length + 2) & 0xff]), exif]);
  const xmpText = Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta exif:GPSLatitude="50,56.3N"/>', 'latin1');
  const xmp = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([(xmpText.length + 2) >> 8, (xmpText.length + 2) & 0xff]), xmpText]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0x33, 0xff, 0xd9]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app1, xmp, sos]);
}

describe('Metadaten', () => {
  test('JPEG: GPS weg, XMP weg, Orientation und Bilddaten bleiben', () => {
    const roh = jpegMitGps();
    const sauber = ohneStandort(roh);
    const breite = Buffer.alloc(24); [50, 1, 56, 1, 22, 1].forEach((v, i) => breite.writeUInt32LE(v, i * 4));
    assert.ok(roh.includes(breite));
    assert.ok(!sauber.includes(breite), 'Koordinaten noch drin');
    assert.ok(!sauber.includes(Buffer.from('GPSLatitude')), 'XMP noch drin');
    assert.ok(sauber.includes(Buffer.from([0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00])), 'Orientation fehlt');
    assert.deepEqual(sauber.subarray(-9), roh.subarray(-9));
    assert.deepEqual(sauber.subarray(0, 2), Buffer.from([0xff, 0xd8]));
  });

  test('PNG: Text-Chunks weg, Bild bleibt gleich; Unbekanntes unverändert', () => {
    const chunk = (typ, daten) => { const l = Buffer.alloc(4); l.writeUInt32BE(daten.length); return Buffer.concat([l, Buffer.from(typ), daten, Buffer.alloc(4)]); };
    const mitText = Buffer.concat([PNG.subarray(0, 33), chunk('tEXt', Buffer.from('Location\0Koeln')), PNG.subarray(33)]);
    assert.deepEqual(ohneStandort(mitText), PNG);
    assert.deepEqual(ohneStandort(Buffer.from('GIF89a...')), Buffer.from('GIF89a...'));
  });

  test('WebP: EXIF-Chunk weg, RIFF-Größe stimmt', () => {
    const c = (typ, daten) => { const l = Buffer.alloc(4); l.writeUInt32LE(daten.length); return Buffer.concat([Buffer.from(typ, 'latin1'), l, daten]); };
    const vp8x = Buffer.alloc(10); vp8x[0] = 0x08;
    const rumpf = Buffer.concat([c('VP8X', vp8x), c('VP8 ', Buffer.from('bilddate')), c('EXIF', Buffer.from('GPS!'))]);
    const kopf = Buffer.alloc(12); kopf.write('RIFF', 0, 'latin1'); kopf.writeUInt32LE(rumpf.length + 4, 4); kopf.write('WEBP', 8, 'latin1');
    const sauber = ohneStandort(Buffer.concat([kopf, rumpf]));
    assert.ok(!sauber.includes(Buffer.from('GPS!')));
    assert.equal(sauber.readUInt32LE(4), sauber.length - 8);
    assert.equal(sauber[20] & 0x08, 0);
  });
});

describe('Export', () => {
  let t, out;
  const voter = { 'x-voter-id': 'v'.repeat(32) };
  before(async () => {
    t = await startInstance();
    out = mkdtempSync(join(tmpdir(), 'wg-snap-'));
    const bild = (await t.req('POST', '/api/uploads', { raw: jpegMitGps(), headers: { 'content-type': 'image/jpeg' } })).json.url;
    const cover = (await t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } })).json.url;
    await t.req('POST', '/api/uploads', { raw: PNG, headers: { 'content-type': 'image/png' } }); // verwaist
    const p = await t.schreibe({ title: 'Erster Titel', body: `Foto: ![Balkon](${bild})`, tags: ['balkon'], coverImage: cover });
    await t.req('PUT', `/api/posts/${p.id}`, { body: { authorName: 'Anna', title: 'Neuer Titel', body: p.body, tags: ['balkon'], coverImage: cover, coverFocus: { x: 30, y: 10 } }, headers: { 'x-edit-token': p.editToken } });
    await t.req('POST', `/api/posts/${p.id}/comments`, { body: { authorName: 'Dana', body: 'Toller Balkon!' } });
    const s = (await t.req('POST', '/api/suggestions', { body: { authorName: 'Bo', title: 'Matcha-Bar' }, headers: voter })).json;
    await t.req('POST', `/api/suggestions/${s.id}/comments`, { body: { authorName: 'Cem', body: 'Ja!' } });
  });
  after(async () => { await t.close(); rmSync(out, { recursive: true, force: true }); });

  test('schreibt Beiträge, Weiterleitungen, Vorschläge, Apps und Stand', () => {
    const r = exportSnapshot({ dataDir: join(t.dataDir, 'data'), outDir: out, jetzt: new Date('2026-12-04T03:00:00Z') });
    assert.deepEqual({ ...r, fehlend: r.fehlend.length }, { posts: 1, vorschlaege: 1, bilder: 2, fehlend: 0 });
    const lies = (n) => JSON.parse(readFileSync(join(out, 'daten', n), 'utf8'));
    assert.deepEqual(lies('stand.json'), { erstellt: '2026-12-04T03:00:00.000Z' });
    const { posts, redirects } = lies('posts.json');
    assert.equal(posts[0].slug, 'neuer-titel');
    assert.deepEqual(posts[0].tags, ['balkon']);
    assert.deepEqual(posts[0].coverFocus, { x: 30, y: 10 });
    assert.equal(posts[0].commentCount, 1);
    assert.deepEqual(Object.keys(posts[0].comments[0]).sort(), ['author', 'body', 'createdAt', 'id']);
    assert.equal(posts[0].comments[0].body, 'Toller Balkon!');
    assert.match(posts[0].body, /Foto/);
    assert.deepEqual(redirects, { 'erster-titel': 'neuer-titel' });
    const { suggestions } = lies('vorschlaege.json');
    assert.equal(suggestions[0].votes, 1);
    assert.equal(suggestions[0].voted, false);
    assert.equal(suggestions[0].commentCount, 1);
    assert.equal(suggestions[0].comments[0].body, 'Ja!');
    assert.equal(lies('apps.json')[0].name, 'Blog');
  });

  test('keine Geheimnisse: keine Tokens, Hashes, Stimmkennungen, kein Secret', () => {
    exportSnapshot({ dataDir: join(t.dataDir, 'data'), outDir: out });
    const alles = readdirSync(join(out, 'daten')).map((n) => readFileSync(join(out, 'daten', n), 'utf8')).join('\n');
    for (const verboten of ['edit_token', 'editToken', 'token', 'voter', 'hash', 'password', 'secret']) assert.ok(!alles.toLowerCase().includes(verboten.toLowerCase()), verboten);
    assert.ok(!/[0-9a-f]{64}/.test(alles), 'sieht nach einem Hash aus');
    assert.ok(!existsSync(join(out, 'secret')));
    assert.ok(!existsSync(join(out, 'wg.db')));
  });

  test('nur benutzte Bilder, JPEG ohne Standort', () => {
    exportSnapshot({ dataDir: join(t.dataDir, 'data'), outDir: out });
    const dateien = readdirSync(join(out, 'uploads'));
    assert.equal(dateien.length, 2);
    const jpg = dateien.find((d) => d.endsWith('.jpg') || d.endsWith('.jpeg'));
    assert.ok(jpg, dateien.join());
    const breite = Buffer.alloc(24); [50, 1, 56, 1, 22, 1].forEach((v, i) => breite.writeUInt32LE(v, i * 4));
    assert.ok(readFileSync(join(t.dataDir, 'data', 'uploads', jpg)).includes(breite), 'Original sollte GPS haben');
    assert.ok(!readFileSync(join(out, 'uploads', jpg)).includes(breite));
  });

  test('alte Datenbank: verständlicher Fehler', () => {
    assert.throws(() => exportSnapshot({ dataDir: join(out, 'gibtsnicht'), outDir: out }), /Keine Datenbank/);
  });
});
