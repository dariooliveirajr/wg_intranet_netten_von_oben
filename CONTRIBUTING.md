# Mitmachen

Kurz und knapp, damit die Entwicklung nachvollziehbar bleibt.

## Branches
- `feat/<thema>` für neue Funktionen, `fix/<thema>` für Fehlerbehebungen, `docs/<thema>` für Dokumentation.
- `main` ist immer lauffähig. Merge per Pull Request bzw. mit `--no-ff`, damit der Verlauf sichtbar bleibt.

## Commits
Conventional Commits, Text auf Deutsch: `feat:`, `fix:`, `docs:`, `test:`, `ci:`, `refactor:`, `chore:`.
Beispiel: `feat: Beiträge nach Tag filtern`

## Architekturentscheidungen
Jede Entscheidung mit Tragweite (neue Abhängigkeit, Datenmodell, Deployment) bekommt ein ADR in `docs/adr/` (nächste freie Nummer, Status, Kontext, Entscheidung, Folgen).

## Tests
- `npm test` (Server und Web) muss grün sein, neue Funktionen bekommen Tests.
- Es gibt keine Nutzerkonten. Tests schreiben Beiträge ohne Anmeldung; Moderation wird per `createApp({ adminPassword })` eingeschaltet, Limits per `postsMaxPerHour` usw. (siehe `server/testutil.js`, `e2e/helpers.js`).
- `npm run test:e2e` für die Browser-Tests (braucht Chrome).
- CI läuft bei jedem Push und Pull Request.

## Betrieb
Siehe `docs/BETRIEB.md`.
