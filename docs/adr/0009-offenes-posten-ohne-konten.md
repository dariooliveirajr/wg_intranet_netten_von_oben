# 0009: Offenes Posten ohne Konten, Moderation per gemeinsamem Passwort
Status: angenommen (ersetzt [0004](0004-konten-und-sitzungen.md))

## Kontext
Niemand soll ein Konto anlegen müssen. Alle im WLAN, auch Gäste, sollen Blogbeiträge schreiben dürfen. Das Konzept aus ADR 0004 (Konten nur per CLI) verlangt Zugriff auf die Server-Konsole und macht Mitmachen unnötig schwer.

## Entscheidung
- Es gibt keine Nutzerkonten mehr (Tabelle `users`, `scripts/add-user.mjs`, `npm run user:add` und `/api/my/posts` entfallen).
- Posten braucht keine Anmeldung. Jeder Beitrag trägt einen frei gewählten Autornamen (1 bis 40 Zeichen, nur Text) und ist sofort veröffentlicht. Entwürfe gibt es nicht mehr.
- Beim Anlegen erzeugt der Server einen Bearbeitungstoken (32 Zufallsbytes, base64url) und liefert ihn genau einmal in der Antwort (`editToken`). In der Datenbank steht nur der SHA-256-Hash (`posts.edit_token_hash`). Ändern und Löschen verlangen den Header `X-Edit-Token` (Vergleich mit `timingSafeEqual`). Der Browser merkt sich den Token je Beitrag in `localStorage`; ein Bearbeitungslink `/beitrag/<slug>#bearbeiten=<token>` überträgt ihn in andere Browser. Das Fragment wird nie an den Server gesendet.
- Moderation: Ist die Umgebungsvariable `WG_ADMIN_PASSWORD` gesetzt, melden sich Moderator:innen mit diesem gemeinsamen Passwort an (kein Konto) und erhalten ein signiertes `HttpOnly`-Cookie. Wer moderiert, darf jeden Beitrag ändern und löschen. Ohne die Variable ist Moderation abgeschaltet (Login antwortet 404).
- Missbrauchsschutz: Rate-Limit pro IP für Beiträge (Standard 10 pro Stunde) und Uploads (30 pro Stunde), Login-Fehlversuche wie bisher begrenzt, Obergrenze für die Gesamtgröße des Upload-Ordners (Standard 500 MB, danach 507). Alle Werte sind über `createApp`-Optionen einstellbar.
- Wird beim Umbenennen der Slug neu gebildet, merkt sich der Server den alten Slug (`slug_redirects`) und leitet alte Links weiter, denn ohne Konten gibt es keinen Weg, geteilte Links nachträglich zu korrigieren.
- Migration (`user_version` 2): `users` entfällt, `posts.author_id` wird durch `author_name` ersetzt (bisheriger Name, sonst „Unbekannt“), Altbeiträge haben keinen Token und sind nur per Moderation änderbar.

## Folgen
- Mitmachen ohne Hürde: Adresse öffnen, schreiben, fertig.
- Der Autorname ist nicht überprüft. Jede Person kann sich als jemand anderes ausgeben.
- Geht der Token verloren (Browserdaten gelöscht, anderes Gerät ohne Link), ist der Beitrag nur noch per Moderation änderbar.
- Tokens liegen im `localStorage`. Wer Zugriff auf das Gerät hat, kann bearbeiten.
- Auch ohne Konten bleibt die Datenbank kleiner und einfacher: keine Passwörter, keine Sitzungen für normale Nutzung.
- Kein TLS: Token und Moderationspasswort laufen unverschlüsselt durchs WLAN (wie bisher akzeptiert).

## Risiken
- **Jede Person im WLAN kann posten**, auch ein Gast oder ein gekapertes Gerät. Inhalte sind sofort für alle sichtbar.
- **Spam und Missbrauch:** Die Limits pro IP bremsen, verhindern es aber nicht (hinter einem NAT teilen sich viele Geräte eine IP; wer die IP wechselt, umgeht das Limit). Der Upload-Ordner ist durch die Größengrenze geschützt, die dann aber auch ehrliche Uploads blockiert, bis aufgeräumt wird.
- **Moderation:** Es gibt keine Vorab-Prüfung, nur Nachmoderation. Ohne gesetztes `WG_ADMIN_PASSWORD` kann niemand fremde Beiträge löschen, außer direkt in der Datenbank. Das gemeinsame Passwort ist nicht einer Person zuzuordnen.
- **Inhalte:** Hass gegen Menschen und Nazipropaganda sind in der WG nicht erwünscht und werden von Moderator:innen entfernt. Der Editor weist darauf hin.
- Hochgeladene Bilder von gelöschten Beiträgen bleiben bis zu einem manuellen Aufräumen liegen.
