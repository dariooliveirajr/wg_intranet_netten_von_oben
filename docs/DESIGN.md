# Design: WG-Intranet „Die Netten von Oben“

Ein kleines Intranet, das auf dem WG-Server läuft und für alle im WLAN erreichbar ist.
Es enthält eine Startseite, einen Blog und eine Übersicht weiterer Apps der WG.

## Ziele
- Erreichbar im WLAN über `http://<server>:8080` (optional per lokalem DNS-Namen).
- Blog, in dem alle im WLAN, auch Gäste, ohne Konto Beiträge schreiben können (Markdown, Bilder), sofort veröffentlicht (ADR 0009).
- Moderation per gemeinsamem Passwort (`WG_ADMIN_PASSWORD`), um Unerwünschtes zu löschen.
- Platz für weitere Apps: Die Startseite liest eine Liste aus `apps.json`.
- Optik und Haltung der WG: Graffiti-Gemälde als Vorlage, deutsch, antifaschistisch, queerfreundlich, gegen Krieg und Polizeigewalt.
- Wenig Betriebsaufwand: ein Prozess, eine SQLite-Datei, ein Upload-Ordner.

## Nicht-Ziele
- Kein Zugriff aus dem Internet (kein TLS, kein Reverse-Proxy im Lieferumfang).
- Keine Kommentare, keine Nutzerkonten, keine Entwürfe und keine Vorab-Prüfung von Beiträgen.

## Architektur
```
Browser (WLAN)
   │  HTTP
   ▼
Node-Prozess (server/index.js)
   ├─ /api/*        JSON-API (Beiträge, Vorschläge, Moderation, Upload, Apps)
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

## API-Vertrag (Version 0.2, ADR 0009)
Alle Antworten sind JSON. Fehler: `{ "error": "<Kurztext auf Deutsch>" }` mit passendem Status. Rate-Limit-Fehler haben Status 429 und den Header `Retry-After`.

| Methode und Pfad | Berechtigung | Beschreibung |
|---|---|---|
| `GET /api/health` | keine | `{ "ok": true }` |
| `GET /api/apps` | keine | Inhalt von `apps.json`: `[{ "name", "description", "url", "icon" }]` |
| `GET /api/posts?page=1&q=&tag=` | keine | `{ "posts": [PostSummary], "total": n, "page": n, "pageSize": 10 }`, nur veröffentlichte |
| `GET /api/posts/:slug` | keine | `Post` mit `comments[]` (ohne `editToken` und Hashes). Die Liste liefert je Beitrag nur `commentCount`. Für einen alten Slug: `{ "redirectTo": "<neuer-slug>" }` mit Status 200 |
| `POST /api/posts` | keine, Limit pro IP (Standard 10/Stunde) | Body `{ authorName (1 bis 40 Zeichen), title, body, tags[], coverImage? }` → `Post` plus einmalig `editToken` (201) |
| `PUT /api/posts/:id` | Header `X-Edit-Token` oder Moderations-Sitzung, sonst 403 | wie POST (ohne Token in der Antwort) → `Post` |
| `DELETE /api/posts/:id` | wie PUT | 204, Kommentare werden mitgelöscht |
| `POST /api/posts/:id/comments` | keine, Beitragslimit | `{ authorName, body (1 bis 5000) }` → `{ id, author, body, createdAt }` plus einmalig `editToken` (201) |
| `DELETE /api/posts/:id/comments/:cid` | `X-Edit-Token` des Kommentars oder Moderation (der Token des Beitrags reicht nicht) | 204 |
| `POST /api/auth/login` | keine | `{ password }` → `{ admin: true }` und Cookie `wg_session`; 404, wenn `WG_ADMIN_PASSWORD` fehlt; 429 nach zu vielen Fehlversuchen |
| `POST /api/auth/logout` | keine | 204, Cookie gelöscht |
| `GET /api/auth/me` | keine | `{ "admin": bool, "moderation": bool }` (`moderation`: ist Moderation eingerichtet) |
| `POST /api/uploads` | keine, Limit pro IP (Standard 30/Stunde) | Rohdaten (`image/jpeg`, `image/png`, `image/webp`, `image/gif`), max. 5 MB → `{ url }`; 507, wenn der Upload-Ordner voll ist (Standard 500 MB) |

| `GET /api/suggestions?zustand=offen\|geschlossen\|alle&sort=beliebt\|neu\|diskutiert&q=&page=1` | keine | `{ "suggestions": [SuggestionSummary], "total", "page", "pageSize": 20, "zustand", "sort", "counts": { "offen", "geschlossen", "alle" } }`. Offen = `offen` und `geplant` |
| `GET /api/suggestions/:id` | keine | `Suggestion` |
| `POST /api/suggestions` | keine, Beitragslimit | Body `{ authorName, title (1 bis 120), body (Markdown, optional) }` → `Suggestion` plus einmalig `editToken` (201); mit `X-Voter-Id` zählt die eigene Stimme sofort |
| `PUT /api/suggestions/:id` | `X-Edit-Token` oder Moderation | wie POST → `Suggestion` |
| `DELETE /api/suggestions/:id` | wie PUT | 204, Stimmen und Kommentare werden mitgelöscht |
| `PUT /api/suggestions/:id/status` | wie PUT | `{ status: "offen"\|"geplant"\|"erledigt"\|"abgelehnt" }` → `Suggestion`; ein Wechsel erscheint als Eintrag `kind: "status"` in der Diskussion |
| `PUT` / `DELETE /api/suggestions/:id/vote` | Header `X-Voter-Id`, Limit pro IP (Standard 300/Stunde) | Stimme setzen bzw. zurücknehmen (idempotent) → `{ id, votes, voted }` |
| `POST /api/suggestions/:id/comments` | keine, Beitragslimit | `{ authorName, body (1 bis 5000) }` → `Comment` plus einmalig `editToken` (201) |
| `DELETE /api/suggestions/:id/comments/:cid` | `X-Edit-Token` des Kommentars oder Moderation (Status-Einträge nur Moderation) | 204 |

`SuggestionSummary`: `{ id, title, author, status, votes, voted, commentCount, createdAt, updatedAt }` (`voted` bezieht sich auf die mitgeschickte `X-Voter-Id`)
`Suggestion`: `SuggestionSummary` plus `body` und `comments: [Comment]` (älteste zuerst)
`Comment`: `{ id, kind: "kommentar"|"status", author, body, createdAt }`

`PostSummary`: `{ id, slug, title, excerpt, author, tags, coverImage, coverFocus: { x, y } | null, commentCount, createdAt, updatedAt }`
`Post`: `PostSummary` plus `body` (Markdown, wird im Browser ohne rohes HTML gerendert) und `comments: [{ id, author, body, createdAt }]` (älteste zuerst).

Sprache der Fehlermeldungen: Mit dem Header `X-Sprache: en` kommt `error` auf Englisch, sonst auf Deutsch (ADR 0015).

Einstellbar per `createApp`-Optionen (und teils per Umgebung, siehe BETRIEB.md): `adminPassword`, `postsMaxPerHour`, `uploadsMaxPerHour`, `rateWindowMs`, `uploadDirMaxBytes`, `loginMaxAttempts`, `loginWindowMs`.

## Datenmodell (SQLite, `user_version` 5)
- `posts(id, slug UNIQUE, title, body, excerpt, cover_image, cover_focus_x, cover_focus_y, published, author_name, edit_token_hash, created_at, updated_at)`. `published` ist nur noch intern: Entwürfe aus dem alten Schema bleiben unsichtbar, neue Beiträge sind immer veröffentlicht. `edit_token_hash` (SHA-256, hex) ist bei Altbeiträgen leer, sie sind nur per Moderation änderbar.
- `slug_redirects(old_slug PRIMARY KEY, post_id)`: alte Slugs umbenannter Beiträge.
- `tags(id, name UNIQUE)` und `post_tags(post_id, tag_id)`.
- `suggestions(id, title, body, author_name, status, edit_token_hash, created_at, updated_at)`, `suggestion_votes(suggestion_id, voter_hash, created_at)` (Primärschlüssel aus beidem: eine Stimme pro Browser), `suggestion_comments(id, suggestion_id, kind, author_name, body, edit_token_hash, created_at)` (ADR 0011).
- `post_comments(id, post_id, author_name, body, edit_token_hash, created_at)`: Kommentare unter Beiträgen, werden mit dem Beitrag gelöscht (ADR 0014).
- Die Tabelle `users` gibt es nicht mehr; die Migration übernimmt den bisherigen Autornamen, sonst „Unbekannt“.

## Nur-Lese-Ansicht (ADR 0012)
`server/export.js` schreibt einen Schnappschuss (`daten/*.json`, benutzte Bilder ohne Standortdaten), `scripts/build.mjs --readonly --snapshot <Ordner>` baut daraus `web/dist-readonly` für Cloudflare Pages. Im Nur-Lese-Build liest `api.js` aus `/daten/*.json` statt aus `/api`; Seiten fragen `useNurLesen()` und blenden Schreiben, Abstimmen, Kommentieren und Moderation aus. Zugriff regelt Cloudflare Access.

## Sicherheit
- Kein Konto: Wer einen Beitrag schreibt, bekommt einmalig einen Bearbeitungstoken (32 Zufallsbytes, base64url). Gespeichert wird nur der SHA-256-Hash; der Vergleich ist zeitkonstant. Der Browser hält den Token im `localStorage`, der Link `/beitrag/<slug>#bearbeiten=<token>` überträgt ihn (das Fragment geht nie an den Server).
- Moderation: ein gemeinsames Passwort aus `WG_ADMIN_PASSWORD`; Sitzung als signiertes Cookie (HMAC, Secret in `data/secret`, zusätzlich vom Passwort abhängig), `HttpOnly`, `SameSite=Lax`, 14 Tage. Ohne die Variable ist Moderation aus.
- Missbrauchsschutz: Rate-Limit pro IP für Beiträge und Uploads, Login-Fehlversuche pro IP begrenzt, Obergrenze für den Upload-Ordner. Hinter einem Proxy oder NAT sehen alle dieselbe IP; die Limits gelten dann gemeinsam.
- Schreibende Endpunkte verlangen `Content-Type: application/json` bzw. ein Bild-MIME; das schützt zusätzlich vor einfachem CSRF.
- Markdown, Titel und Autorname werden nie als HTML eingefügt, daher kein XSS.
- Upload: Typ per Magic Bytes geprüft, Dateiname zufällig, Größe begrenzt.
- Offenes Risiko: Jede Person im WLAN kann posten (Spam, Beleidigungen). Es gibt nur Nachmoderation.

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
1. 0.1: Startseite, Blog, Editor, Upload, Apps-Liste, Deployment. 0.2: Posten ohne Konten, Moderation per Passwort. 0.3: Vorschläge mit Abstimmung und Diskussion.
2. Später: Kommentare, Putzplan, Einkaufsliste, Kalender als eigene Apps hinter der Apps-Liste.
