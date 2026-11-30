# E2E-Tests

Browser-Tests mit `node:test` und `playwright-core` gegen ein echtes Backend.

```sh
npm run test:e2e
```

Das Skript baut zuerst `web/dist` (`node scripts/build.mjs`) und führt die Testdateien nacheinander aus.

## Aufbau
- `helpers.js`: startet pro Testdatei ein Backend (`createApp`) mit temporärem `DATA_DIR` auf freiem Port, legt über `scripts/add-user.mjs` die Nutzer `alex` und `robin` an (Passwort per `WG_PASSWORD`), startet Chrome und räumt am Ende auf. Dazu API-Hilfen zum Seeden und ein Test-PNG.
- `erwartung.js`: kleine `expect`-Variante mit Auto-Waiting (Polling), keine festen Pausen.
- `*.test.js`: Szenarien (Startseite, Anmeldung, Blog-Flows, XSS, Rechte, Suche, Navigation, Barrierefreiheit, Screenshots).
- `screenshots/`: Ausgabe von `screenshots.test.js`, nicht im Git.

Die Tests suchen nur über sichtbare Rollen, Labels und Texte, nie über Test-IDs.

## Chrome
Pfad aus `CHROME_PATH`, sonst `CHROME_BIN`, sonst `/usr/bin/google-chrome`. Die CI reicht beide Variablen durch.

## Einzelne Datei
```sh
node scripts/build.mjs && node --test e2e/auth.test.js
```
`web/dist` muss vorhanden sein (fehlt es, baut `helpers.js` es einmal). Nach Änderungen an `web/` neu bauen.
