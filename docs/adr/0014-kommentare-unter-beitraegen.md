# 0014: Kommentare unter Blogbeiträgen
Status: angenommen

## Kontext
Unter Vorschlägen kann man schon diskutieren (ADR 0011), unter Blogbeiträgen nicht. Reaktionen auf Beiträge landeten deshalb im Chat und waren im Intranet nicht zu sehen.

## Entscheidung
- Kommentare funktionieren wie bei den Vorschlägen: frei gewählter Name, Markdown (ADR 0005), einmaliger Bearbeitungstoken pro Kommentar (nur der Hash wird gespeichert), ohne Konto. Löschen darf, wer den Token hat, und die Moderation. Bearbeiten gibt es nicht.
- Eigene Tabelle `post_comments` (Migration 5), mit `ON DELETE CASCADE` an `posts`: Wird ein Beitrag gelöscht, verschwinden seine Kommentare. Der Token des Beitrags berechtigt nicht zum Löschen fremder Kommentare; das bleibt bei der Moderation.
- API: `POST /api/posts/:id/comments` und `DELETE /api/posts/:id/comments/:cid`. `GET /api/posts/:slug` liefert `comments[]`, die Liste nur `commentCount` (für die Karten).
- Kommentare zählen zum selben Limit pro IP wie Beiträge und Vorschläge.
- Oberfläche: Abschnitt „Kommentare“ unter dem Beitrag mit denselben Bausteinen wie die Diskussion bei Vorschlägen. Die Karte zeigt die Zahl der Kommentare.
- Nur-Lese-Schnappschuss (ADR 0012): Kommentare werden mit exportiert und angezeigt, statt des Formulars steht „Komm vorbei“. Bilder in Kommentaren kommen mit in den Schnappschuss.

## Folgen
- Wie bei Beiträgen kann jede Person im WLAN unter beliebigem Namen schreiben. Die Moderation löscht, was nicht passt.
- Geht der Token verloren (anderer Browser, gelöschter Speicher), kann nur noch die Moderation den Kommentar löschen.
- Der Export liest weiter ältere Datenbanken: ohne `post_comments` gibt es einfach keine Kommentare.
