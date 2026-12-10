# 0012: Nur-Lese-Ansicht für Freund:innen auf Cloudflare Pages hinter Cloudflare Access
Status: angenommen

## Kontext
Freund:innen außerhalb der WG sollen Blog und Vorschläge lesen können, samt Fotos. Mitmachen (schreiben, abstimmen, kommentieren) soll weiter nur im WLAN gehen. Der Server (FS01 im Homelab, ADR 0010) soll dafür nicht ins Internet. Die Inhalte waren fürs WLAN gedacht und sollen nicht öffentlich werden, sondern nur für ausgewählte Personen sichtbar sein.

Verworfen:
- **Heroku:** kostet, das Dateisystem ist flüchtig (SQLite und Uploads gingen verloren), und es liefe die ganze dynamische App, obwohl nur gelesen wird.
- **GitHub Pages:** die Seite wäre öffentlich, auch bei privatem Repository; Inhalte landeten in einer Git-Historie.
- **Cloudflare Tunnel auf den Live-Server:** immer aktuell, aber der Heimserver hinge am Internet und müsste laufen.

## Entscheidung
- **Schnappschuss statt Live-Zugriff.** `server/export.js` liest die Datenbank nur lesend und schreibt `daten/stand.json`, `apps.json`, `posts.json` (mit Text und Weiterleitungen) und `vorschlaege.json` (mit Diskussion) sowie die **benutzten** Bilder nach `uploads/`. Verwaiste Uploads gelöschter Beiträge kommen nicht mit.
- **Keine Geheimnisse im Export:** keine Bearbeitungstokens, Hashes, Stimmkennungen, kein Secret, keine Datenbank. Ein Test prüft das.
- **Standortdaten:** JPEGs verlieren den GPS-Block im EXIF sowie XMP und IPTC (die Ausrichtung bleibt), PNGs ihre Text- und EXIF-Chunks, WebPs ihre EXIF- und XMP-Chunks. Die Originale im WLAN bleiben unverändert.
- **Gleiche App, anderer Modus.** `scripts/build.mjs --readonly --snapshot <Ordner>` baut nach `web/dist-readonly` mit `__WG_READONLY__ = true`. `api.js` beantwortet dann Leseanfragen aus den JSON-Dateien (Suche, Tags, Sortierung und Seiten im Browser, `lib/snapshot.js`), Schreibanfragen werden abgelehnt. Die Oberfläche blendet Schreiben, Abstimmen, Kommentieren und Moderation aus, zeigt den Stempel „Nur Lesezugriff“, einen „Komm vorbei“-Hinweis (Mitmachen nur im WLAN) und im Footer den Stand. Schreibseiten führen zu „Nur bei uns im WLAN“.
- **Hosting:** Cloudflare Pages (statisch, Upload per `wrangler pages deploy`, unbekannte Pfade fallen auf `index.html` zurück). `_headers` setzt dieselben Sicherheits-Header wie der Server und `noindex`.
- **Zugriff:** Cloudflare Access mit einer Liste erlaubter E-Mail-Adressen und Einmal-Code per Mail. Freund:innen brauchen kein Cloudflare-Konto. Die Liste liegt nur bei Cloudflare, nicht in einem Repository.
- **Ablauf:** `deploy/windows/Export-WgSnapshot.ps1` (auf dem Server) und `deploy/windows/Publish-WgSnapshot.ps1` (auf dem Build-Rechner, Token per Umgebungsvariable). Zeitplan und Ablage des Tokens regelt das Homelab.

## Folgen
- Kein offener Port zum Heimserver; fällt der Server aus, bleibt die Ansicht erreichbar.
- Die Ansicht ist so aktuell wie der letzte Lauf.
- Freund:innen melden sich höchstens etwa einmal im Monat neu an (längste Sitzungsdauer bei Access).
- Wer auf der Liste steht, kann Texte und Fotos speichern und weitergeben. Vor dem Start die Zustimmung der WG einholen.
- Der kostenlose Access-Tarif reicht für bis zu 50 Personen; Pages hat Grenzen pro Upload (Dateizahl, 25 MB pro Datei), die bei 5 MB pro Bild weit weg sind.

## Nachtrag (Dezember 2026): Passwort statt E-Mail-Liste
Die WG möchte Freund:innen lieber ein Passwort sagen, als jede E-Mail-Adresse in Cloudflare Access einzutragen.

- **Passwortsperre in Pages selbst:** `deploy/cloudflare/lesesperre.js` wird beim Build nach `web/dist-readonly/_worker.js` kopiert. Cloudflare Pages führt die Datei vor **jeder** Anfrage aus (Advanced Mode) und liefert sie selbst nie aus. Ohne gültiges Cookie gibt es nur eine Passwortseite (Status 401), keine App, keine JSON-Daten, keine Fotos.
- **Kein Klartext im Repository:** dort steht nur der SHA-256 des Passworts. Ein anderes Passwort setzt man als Secret `WG_LESE_PASSWORT` im Pages-Projekt; das überschreibt den Hash.
- **Cookie:** HMAC über den Passwort-Hash, `HttpOnly; Secure; SameSite=Lax`, 30 Tage. Ändert sich das Passwort, verfallen alle Cookies. Abmelden: `/__abmelden`.
- **Cloudflare Access** ist damit nicht mehr nötig. Bleibt es eingeschaltet, müssen Freund:innen beides schaffen (Mail-Code und Passwort).

Folgen: Wer das Passwort kennt, kann es weitergeben, und es gibt keine Liste, wer reinkommt. Ein Passwort lässt sich durchprobieren; es gibt keine Sperre nach Fehlversuchen. Für eine Freundesseite mit Nur-Lese-Inhalten ist das in Ordnung. Wer mehr will, schaltet zusätzlich wieder Access ein. Wer das Repository lesen kann, kennt den Hash und könnte sich ein Cookie bauen; das sind ohnehin nur wir.
