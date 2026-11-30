# Design: WG-Intranet „Die Netten von Oben“

Ein kleines Intranet, das auf dem WG-Server läuft und für alle im WLAN erreichbar ist.
Es enthält eine Startseite, einen Blog und eine Übersicht weiterer Apps der WG.

## Ziele
- Erreichbar im WLAN über `http://<server>:8080` (optional per lokalem DNS-Namen).
- Blog, in dem alle Bewohner:innen Beiträge schreiben können (Markdown, Bilder).
- Platz für weitere Apps: Die Startseite liest eine Liste aus `apps.json`.
- Optik und Haltung der WG: Graffiti-Gemälde als Vorlage, deutsch, antifaschistisch, queerfreundlich, gegen Krieg und Polizeigewalt.
- Wenig Betriebsaufwand: ein Prozess, eine SQLite-Datei, ein Upload-Ordner.

## Nicht-Ziele
- Kein Zugriff aus dem Internet (kein TLS, kein Reverse-Proxy im Lieferumfang).
- Keine Kommentare und keine öffentliche Registrierung in Version 0.1.

## Architektur
```
Browser (WLAN)
   │  HTTP
   ▼
Node-Prozess (server/index.js)
   ├─ /api/*        JSON-API (Beiträge, Login, Upload, Apps)
   ├─ /uploads/*    hochgeladene Bilder (data/uploads)
   └─ /*            React-SPA aus web/dist (Fallback auf index.html)
        │
        ▼
   SQLite (data/wg.db) via node:sqlite
```

## Verzeichnisse
| Pfad | Inhalt |
|---|---|
| `server/` | Backend (ohne Framework), Tests mit `node:test` |
| `web/src/` | React-App, `web/public/` statische Dateien, Build mit esbuild |
| `assets/` | Quellbilder, u. a. `wg-bild.jpg` (Gemälde, Stilvorlage) |
| `apps.json` | Liste der Apps auf der Startseite |
| `deploy/` | Dockerfile, Compose, Kubernetes-Manifeste |
| `e2e/` | Browser-Tests (Chrome über playwright-core) |
| `docs/adr/` | Architekturentscheidungen |

## API-Vertrag (Version 0.1)
Alle Antworten sind JSON. Fehler: `{ "error": "<Kurztext auf Deutsch>" }` mit passendem Status.

| Methode und Pfad | Auth | Beschreibung |
|---|---|---|
| `GET /api/health` | nein | `{ "ok": true }` |
| `GET /api/apps` | nein | Inhalt von `apps.json`: `[{ "name", "description", "url", "icon" }]` |
| `GET /api/posts?page=1&q=&tag=` | nein | `{ "posts": [PostSummary], "total": n, "page": n, "pageSize": 10 }`, nur veröffentlichte |
| `GET /api/posts/:slug` | nein | `Post` (veröffentlicht); Autor:innen sehen auch eigene Entwürfe |
| `POST /api/posts` | ja | Body `{ title, body, tags[], coverImage?, published }` → `Post` (201) |
| `PUT /api/posts/:id` | ja (Autor:in) | wie POST → `Post` |
| `DELETE /api/posts/:id` | ja (Autor:in) | 204 |
| `GET /api/my/posts` | ja | eigene Beiträge inklusive Entwürfen, als `PostSummary[]` |
| `POST /api/auth/login` | nein | `{ name, password }` → `{ user }` und Cookie `wg_session` |
| `POST /api/auth/logout` | ja | 204 |
| `GET /api/auth/me` | nein | `{ user: {id,name} \| null }` |
| `POST /api/uploads` | ja | Rohdaten (`image/jpeg`, `image/png`, `image/webp`, `image/gif`), max. 5 MB → `{ url }` |

`PostSummary`: `{ id, slug, title, excerpt, author, tags, coverImage, published, createdAt, updatedAt }`
`Post`: `PostSummary` plus `body` (Markdown, wird im Browser ohne rohes HTML gerendert).

## Datenmodell (SQLite)
- `users(id, name UNIQUE, password_hash, created_at)`
- `posts(id, slug UNIQUE, title, body, excerpt, cover_image, published, author_id, created_at, updated_at)`
- `tags(id, name UNIQUE)` und `post_tags(post_id, tag_id)`

## Sicherheit
- Passwörter mit `scrypt` und Salt; Sitzungen als signierte Cookies (HMAC, Secret in `data/secret`), `HttpOnly`, `SameSite=Lax`.
- Schreibende Endpunkte verlangen `Content-Type: application/json` bzw. ein Bild-MIME; das schützt zusätzlich vor einfachem CSRF.
- Markdown wird nie als HTML eingefügt, daher kein XSS über Beiträge.
- Upload: Typ per Magic Bytes geprüft, Dateiname zufällig, Größe begrenzt.
- Login-Versuche pro IP begrenzt.
- Konten werden nur per `npm run user:add` angelegt (kein offenes Registrieren im WLAN).

## Design-System (aus dem Gemälde)
Quelle: `assets/wg-bild.jpg`: roter OSB-Hintergrund, türkise Spraybuchstaben mit dunklerem Verlauf, dicke schwarze Kontur, weiße Außenkontur, wackelige Kanten.

| Token | Wert | Verwendung |
|---|---|---|
| `--rot` | `#A8202B` | Flächen, Hintergrund der Hero |
| `--rot-dunkel` | `#6E1219` | Schatten, Hover |
| `--tuerkis` | `#5FA9A6` | Primärfarbe für Schrift auf Rot, Akzente |
| `--tuerkis-hell` | `#9BCFC9` | Highlights |
| `--tuerkis-tief` | `#2B7A7D` | Verläufe, Links auf Hell |
| `--schwarz` | `#0F0F0F` | Konturen, Text |
| `--creme` | `#F4ECDC` | Papierfläche, Außenkontur |
| `--osb` | `#D1A765` | Holztextur, Details |

- Überschriften: dicke Graffiti-Anmutung (System-Fonts als Fallback, Kontur per `text-shadow`/`paint-order`), Fließtext gut lesbar auf Creme.
- Formen: leicht schiefe Karten, dicke schwarze Rahmen mit cremefarbenem Außenrand, Textur per SVG-Filter (`feTurbulence`), keine Rundungen wie bei Standard-UI.
- Logo: Wortmarke „Die Netten von Oben“ in zwei Zeilen wie auf dem Gemälde, plus kompaktes Signet für Favicon.
- Barrierefreiheit: Kontrast mindestens AA für Fließtext, sichtbarer Fokus, Bewegungen respektieren `prefers-reduced-motion`.

## Inhalt und Haltung
Alle Texte deutsch. Startseite mit Haltungs-Sektion: gegen Faschismus, Krieg und Polizeigewalt; für ein solidarisches Miteinander, queerfreundlicher Raum. Kein fremdes Markenmaterial, nur eigene Gestaltung.

## Entwicklungsprozess
- `main` ist immer lauffähig; Arbeit in Branches `feat/*`, `fix/*`, `docs/*`, Merge mit `--no-ff`.
- Commits nach Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `ci:`).
- Jede Entscheidung mit Tragweite bekommt ein ADR in `docs/adr/`.
- CI (GitHub Actions) führt Build und Tests bei jedem Push und Pull Request aus; CD baut ein Container-Image und rollt es auf dem WG-Server aus.
- Reihenfolge: Plan → Entwicklung auf Branches → Tests → Review → Merge.

## Roadmap
1. 0.1: Startseite, Blog, Login, Editor, Upload, Apps-Liste, Deployment.
2. Später: Kommentare, Putzplan, Einkaufsliste, Kalender als eigene Apps hinter der Apps-Liste.
