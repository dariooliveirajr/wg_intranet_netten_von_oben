// Nur-Lese-Schnappschuss (ADR 0012): liest die Datenbank, schreibt JSON und die benutzten Bilder (ohne Standortdaten).
// Aufruf: node server/export.js --data-dir <DATA_DIR> --out <Ordner> [--apps <apps.json>]
// Keine Bearbeitungstokens, keine Stimmkennungen, kein Secret: nur, was jede Person im WLAN ohnehin sieht.
import { DatabaseSync } from 'node:sqlite';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ohneStandort } from './metadaten.js';
import { fokusAusZeile, kommentarAusZeile } from './posts.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SCHEMA_MINDESTENS = 3;
const UPLOAD_LINK = /\/uploads\/([A-Za-z0-9._-]+)/g;

function oeffne(dataDir) {
  const datei = join(dataDir, 'wg.db');
  if (!existsSync(datei)) throw new Error(`Keine Datenbank gefunden: ${datei}`);
  const db = new DatabaseSync(datei, { readOnly: true });
  const v = db.prepare('PRAGMA user_version').get().user_version;
  if (v < SCHEMA_MINDESTENS) {
    db.close();
    throw new Error(`Die Datenbank hat Schema-Version ${v}, nötig ist ${SCHEMA_MINDESTENS}. Bitte zuerst die App aktualisieren und einmal starten.`);
  }
  return db;
}

/** Liest alles Öffentliche aus der Datenbank. */
export function leseInhalte(db) {
  const tags = new Map();
  for (const r of db.prepare('SELECT pt.post_id, t.name FROM post_tags pt JOIN tags t ON t.id = pt.tag_id ORDER BY t.name').all()) {
    if (!tags.has(r.post_id)) tags.set(r.post_id, []);
    tags.get(r.post_id).push(r.name);
  }
  // Kommentare gibt es erst ab Schema 5; ältere Datenbanken exportieren ohne.
  const postKommentare = new Map();
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'post_comments'").get()) {
    for (const c of db.prepare('SELECT * FROM post_comments ORDER BY created_at, id').all()) {
      if (!postKommentare.has(c.post_id)) postKommentare.set(c.post_id, []);
      postKommentare.get(c.post_id).push(kommentarAusZeile(c));
    }
  }
  const posts = db
    .prepare('SELECT * FROM posts WHERE published = 1 ORDER BY created_at DESC, id DESC')
    .all()
    .map((r) => {
      const comments = postKommentare.get(r.id) || [];
      return {
        id: r.id, slug: r.slug, title: r.title, excerpt: r.excerpt, author: r.author_name, tags: tags.get(r.id) || [],
        coverImage: r.cover_image, coverFocus: fokusAusZeile(r), commentCount: comments.length,
        createdAt: r.created_at, updatedAt: r.updated_at, body: r.body, comments,
      };
    });
  const redirects = Object.fromEntries(
    db.prepare('SELECT r.old_slug, p.slug FROM slug_redirects r JOIN posts p ON p.id = r.post_id WHERE p.published = 1').all().map((r) => [r.old_slug, r.slug]),
  );
  const kommentare = new Map();
  for (const c of db.prepare('SELECT * FROM suggestion_comments ORDER BY created_at, id').all()) {
    if (!kommentare.has(c.suggestion_id)) kommentare.set(c.suggestion_id, []);
    kommentare.get(c.suggestion_id).push({ id: c.id, kind: c.kind, author: c.author_name, body: c.body, createdAt: c.created_at });
  }
  const stimmen = new Map(db.prepare('SELECT suggestion_id, COUNT(*) AS n FROM suggestion_votes GROUP BY suggestion_id').all().map((r) => [r.suggestion_id, r.n]));
  const suggestions = db
    .prepare('SELECT * FROM suggestions ORDER BY created_at DESC, id DESC')
    .all()
    .map((s) => {
      const comments = kommentare.get(s.id) || [];
      return {
        id: s.id, title: s.title, author: s.author_name, status: s.status, votes: stimmen.get(s.id) || 0, voted: false,
        commentCount: comments.filter((c) => c.kind === 'kommentar').length, createdAt: s.created_at, updatedAt: s.updated_at,
        body: s.body, comments,
      };
    });
  return { posts, redirects, suggestions };
}

/** Dateinamen aller Bilder, die veröffentlichte Inhalte benutzen (Cover und Links im Text). */
export function benutzteBilder({ posts, suggestions }) {
  const namen = new Set();
  const suche = (text) => { for (const m of String(text || '').matchAll(UPLOAD_LINK)) namen.add(m[1]); };
  for (const p of posts) { suche(p.coverImage); suche(p.body); for (const c of p.comments || []) suche(c.body); }
  for (const s of suggestions) { suche(s.body); for (const c of s.comments) suche(c.body); }
  return [...namen].sort();
}

/**
 * Schreibt den Schnappschuss nach `outDir`: daten/*.json und uploads/. Der Ordner wird vorher geleert.
 * Liefert eine kleine Zusammenfassung.
 */
export function exportSnapshot({ dataDir, outDir, appsFile = join(ROOT, 'apps.json'), jetzt = new Date() }) {
  const db = oeffne(resolve(dataDir));
  let inhalte;
  try { inhalte = leseInhalte(db); } finally { db.close(); }

  outDir = resolve(outDir);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, 'daten'), { recursive: true });
  mkdirSync(join(outDir, 'uploads'), { recursive: true });

  let apps = [];
  try { const a = JSON.parse(readFileSync(appsFile, 'utf8')); if (Array.isArray(a)) apps = a; } catch { /* leer */ }
  const schreibe = (name, daten) => writeFileSync(join(outDir, 'daten', name), JSON.stringify(daten));
  schreibe('stand.json', { erstellt: jetzt.toISOString() });
  schreibe('apps.json', apps);
  schreibe('posts.json', { posts: inhalte.posts, redirects: inhalte.redirects });
  schreibe('vorschlaege.json', { suggestions: inhalte.suggestions });

  const fehlend = [];
  const bilder = benutzteBilder(inhalte);
  for (const name of bilder) {
    const quelle = join(resolve(dataDir), 'uploads', name);
    if (!existsSync(quelle)) { fehlend.push(name); continue; }
    if (/\.(jpe?g|png|webp)$/i.test(name)) writeFileSync(join(outDir, 'uploads', name), ohneStandort(readFileSync(quelle)));
    else copyFileSync(quelle, join(outDir, 'uploads', name));
  }
  return { posts: inhalte.posts.length, vorschlaege: inhalte.suggestions.length, bilder: bilder.length - fehlend.length, fehlend };
}

function argumente(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--(data-dir|out|apps)$/.exec(argv[i]);
    if (m) a[m[1]] = argv[++i];
  }
  return a;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = argumente(process.argv.slice(2));
  if (!a['data-dir'] || !a.out) {
    console.error('Aufruf: node server/export.js --data-dir <DATA_DIR> --out <Ordner> [--apps <apps.json>]');
    process.exit(2);
  }
  try {
    const r = exportSnapshot({ dataDir: a['data-dir'], outDir: a.out, ...(a.apps ? { appsFile: a.apps } : {}) });
    console.log(`Schnappschuss: ${r.posts} Beiträge, ${r.vorschlaege} Vorschläge, ${r.bilder} Bilder → ${resolve(a.out)}`);
    if (r.fehlend.length) console.warn(`Fehlende Bilder (übersprungen): ${r.fehlend.join(', ')}`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
