import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Migrationen: Index + 1 = user_version nach dem Ausführen.
export const MIGRATIONS = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    excerpt TEXT NOT NULL DEFAULT '',
    cover_image TEXT,
    published INTEGER NOT NULL DEFAULT 0,
    author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_posts_created ON posts(created_at DESC, id DESC);
  CREATE INDEX idx_posts_author ON posts(author_id);
  CREATE TABLE tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE
  );
  CREATE TABLE post_tags (
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, tag_id)
  );
  CREATE INDEX idx_post_tags_tag ON post_tags(tag_id);
  `,
  // 2 (ADR 0009): keine Konten mehr. posts.author_id wird zu author_name, neuer edit_token_hash,
  // Tabelle slug_redirects. Die Spalte `published` bleibt nur intern: alte Entwürfe bleiben unsichtbar.
  `
  CREATE TABLE posts_neu (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    excerpt TEXT NOT NULL DEFAULT '',
    cover_image TEXT,
    published INTEGER NOT NULL DEFAULT 1,
    author_name TEXT NOT NULL,
    edit_token_hash TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  INSERT INTO posts_neu (id, slug, title, body, excerpt, cover_image, published, author_name, edit_token_hash, created_at, updated_at)
    SELECT p.id, p.slug, p.title, p.body, p.excerpt, p.cover_image, p.published,
           COALESCE(NULLIF(TRIM(u.name), ''), 'Unbekannt'), NULL, p.created_at, p.updated_at
    FROM posts p LEFT JOIN users u ON u.id = p.author_id;
  DROP TABLE posts;
  ALTER TABLE posts_neu RENAME TO posts;
  CREATE INDEX idx_posts_created ON posts(created_at DESC, id DESC);
  DROP TABLE users;
  CREATE TABLE slug_redirects (
    old_slug TEXT PRIMARY KEY,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE
  );
  CREATE INDEX idx_slug_redirects_post ON slug_redirects(post_id);
  `,
  // 3 (ADR 0011): Vorschläge mit Stimmen und Diskussion.
  `
  CREATE TABLE suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    author_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'geplant', 'erledigt', 'abgelehnt')),
    edit_token_hash TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX idx_suggestions_created ON suggestions(created_at DESC, id DESC);
  CREATE TABLE suggestion_votes (
    suggestion_id INTEGER NOT NULL REFERENCES suggestions(id) ON DELETE CASCADE,
    voter_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (suggestion_id, voter_hash)
  );
  CREATE TABLE suggestion_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    suggestion_id INTEGER NOT NULL REFERENCES suggestions(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'kommentar' CHECK (kind IN ('kommentar', 'status')),
    author_name TEXT NOT NULL,
    body TEXT NOT NULL,
    edit_token_hash TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_suggestion_comments_suggestion ON suggestion_comments(suggestion_id, created_at, id);
  `,
  // 4 (ADR 0013): Fokuspunkt des Titelbilds in Prozent (0–100). NULL heißt Bildmitte.
  `
  ALTER TABLE posts ADD COLUMN cover_focus_x INTEGER;
  ALTER TABLE posts ADD COLUMN cover_focus_y INTEGER;
  `,
  // 5 (ADR 0014): Kommentare unter Blogbeiträgen, wie bei den Vorschlägen.
  `
  CREATE TABLE post_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL,
    edit_token_hash TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_post_comments_post ON post_comments(post_id, created_at, id);
  `,
];

export function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  if (current >= MIGRATIONS.length) return;
  // Tabellen umbauen: Fremdschlüssel aus, sonst löscht DROP TABLE posts die post_tags per CASCADE.
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    runMigrations(db, current);
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
}

function runMigrations(db, current) {
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]);
      if (db.prepare('PRAGMA foreign_key_check').all().length) {
        throw new Error('Migration hinterlässt kaputte Fremdschlüssel.');
      }
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

export function openDb(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'wg.db'));
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  migrate(db);
  return db;
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
