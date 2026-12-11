# 0015: Oberfläche auf Englisch umschaltbar
Status: angenommen

## Kontext
Gäste und Freund:innen, die kein Deutsch sprechen, kommen in der WG und in der Nur-Lese-Ansicht (ADR 0012) vorbei. Die Oberfläche war nur auf Deutsch.

## Entscheidung
- **Deutsch bleibt die Quelle.** Jeder Text steht im Code auf Deutsch und geht durch `t()` aus `web/src/lib/i18n.js`. Auf Englisch schlägt `t()` ihn in `web/src/lib/en.js` nach; fehlt ein Eintrag, bleibt der Text Deutsch. Platzhalter wie `{n}` werden eingesetzt, `anzahl()` wählt Einzahl oder Mehrzahl. Keine Bibliothek: Ein Wörterbuch mit rund 250 Einträgen braucht keine.
- **Umschalter** in der Navigation (`EN` / `DE`). Die Wahl merkt sich der Browser im `localStorage` (`wg-sprache`). Ohne Wahl gilt Deutsch, auch wenn der Browser eine andere Sprache meldet: Die WG spricht Deutsch, die Umschaltung ist ein Angebot. `<html lang>` folgt der Sprache, damit Screenreader richtig vorlesen.
- App hält die Sprache im State; ein Wechsel rendert alles neu, ohne die Seite neu zu laden. Was im Editor schon getippt ist, bleibt erhalten.
- **Fehlermeldungen des Servers:** Der Browser schickt bei Englisch den Header `X-Sprache: en`; die Fehlerbehandlung übersetzt die Meldung kurz vor dem Senden (`server/sprache.js`), feste Texte und einige Muster. Die API-Logik bleibt deutsch und unverändert.
- **Nicht übersetzt:** Inhalte (Beiträge, Kommentare, Vorschläge), Namen, die Sticker-Bilder, Status-Werte in der API (`offen`, `geplant` …, nur ihre Anzeige wird übersetzt) und die App-Liste aus `apps.json`.
- Ein Test prüft, dass jeder Text, der im Code durch `t()` geht, einen englischen Eintrag hat und die Platzhalter übereinstimmen.

## Folgen
- Neue Texte brauchen einen Eintrag in `en.js`, sonst schlägt `npm test` fehl.
- Texte, die nicht durch `t()` gehen, bleiben unbemerkt Deutsch; beim Review darauf achten.
- Die Nur-Lese-Ansicht bekommt den Umschalter automatisch mit.
