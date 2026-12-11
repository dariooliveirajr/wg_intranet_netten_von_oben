# 0013: Titelbild ganz im Beitrag, Fokuspunkt für die Karten
Status: angenommen

## Kontext
Das Titelbild wurde an zwei Stellen mittig beschnitten: in der Karte (Startseite, Blog) auf 16:9 und auf der Beitragsseite auf höchstens 26rem Höhe. Bei Fotos im Hochformat lag das Gesicht meist im oberen Drittel und wurde abgeschnitten.

## Entscheidung
- **Beitragsseite:** Das Titelbild steht immer ganz, im eigenen Seitenverhältnis (auch Hochformat), zentriert und in der Höhe auf `min(40rem, 80vh)` begrenzt. Kein Beschnitt mehr.
- **Karten:** bleiben 16:9, damit das Raster gleichmäßig bleibt. Wer schreibt, setzt im Editor einen **Fokuspunkt** (Klick ins Bild oder Pfeiltasten); die Karte schneidet per `object-position` um diesen Punkt zu. Daneben zeigt der Editor die Karte als Vorschau.
- Datenmodell: Migration 4 ergänzt `posts.cover_focus_x` und `posts.cover_focus_y` (ganze Prozent 0–100, `NULL` = Bildmitte). Die API nimmt und liefert `coverFocus: { x, y }` oder `null`; ohne Titelbild wird der Punkt verworfen. Der Nur-Lese-Schnappschuss (ADR 0012) exportiert den Punkt mit.
- Keine automatische Gesichtserkennung: dafür bräuchte es eine Bildanalyse-Bibliothek, und ein Klick der Person, die schreibt, ist zuverlässiger.

## Folgen
- Bestehende Beiträge behalten den mittigen Ausschnitt, bis jemand im Editor einen Punkt setzt.
- Ein neues Titelbild setzt den Punkt zurück auf die Bildmitte.
- Der Export liest auch ältere Datenbanken (Schema 3): fehlen die Spalten, gilt die Bildmitte.
