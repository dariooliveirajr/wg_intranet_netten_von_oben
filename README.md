# Die Netten von Oben: WG-Intranet

Intranet für alle im WLAN der WG: Startseite, Blog, Vorschläge (abstimmen und diskutieren wie bei Issues) und eine Übersicht weiterer Apps.
Stack: Node 22 und React 19, SQLite, esbuild. Design und Hintergründe: [docs/DESIGN.md](docs/DESIGN.md), Entscheidungen: [docs/adr](docs/adr/README.md).

## Schnellstart
```bash
npm install
npm run build
npm start                      # http://<server>:8080
```
Es gibt keine Konten: Alle im WLAN können ohne Anmeldung Beiträge schreiben (ADR 0009).

Konfiguration per Umgebung: `PORT` (8080), `HOST` (0.0.0.0), `DATA_DIR` (./data).
Optional: `WG_ADMIN_PASSWORD` schaltet die Moderation ein (gemeinsames Passwort, Link „Moderation“ im Footer; ohne die Variable ist sie aus). Limits: `WG_POSTS_PRO_STUNDE` (10), `WG_UPLOADS_PRO_STUNDE` (30), `WG_STIMMEN_PRO_STUNDE` (300), `WG_UPLOAD_MAX_MB` (500).

## Entwickeln
```bash
npm test         # Backend- und Frontend-Tests
npm run test:e2e # Browser-Tests (benötigt Chrome)
```

## Nur-Lese-Ansicht für Freund:innen
Ein Schnappschuss (ohne Tokens, Fotos ohne Standortdaten) kann auf Cloudflare Pages liegen, gesperrt mit einem gemeinsamen Passwort: `npm run export -- --data-dir data --out snapshot`, dann `npm run build:readonly -- snapshot`. Einrichtung: [docs/BETRIEB.md](docs/BETRIEB.md), Hintergründe: ADR 0012.

## Betrieb
Siehe `deploy/` (Docker Compose, Kubernetes).
