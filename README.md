# Die Netten von Oben: WG-Intranet

Intranet für alle im WLAN der WG: Startseite, Blog und eine Übersicht weiterer Apps.
Stack: Node 22 und React 19, SQLite, esbuild. Design und Hintergründe: [docs/DESIGN.md](docs/DESIGN.md), Entscheidungen: [docs/adr](docs/adr/README.md).

## Schnellstart
```bash
npm install
npm run build
npm run user:add -- <name>     # fragt nach dem Passwort
npm start                      # http://<server>:8080
```
Konfiguration per Umgebung: `PORT` (8080), `HOST` (0.0.0.0), `DATA_DIR` (./data).

## Entwickeln
```bash
npm test         # Backend- und Frontend-Tests
npm run test:e2e # Browser-Tests (benötigt Chrome)
```

## Betrieb
Siehe `deploy/` (Docker Compose, Kubernetes).
