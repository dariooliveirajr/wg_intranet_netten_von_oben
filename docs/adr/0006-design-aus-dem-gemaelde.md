# 0006: Design-System aus dem WG-Gemälde
Status: angenommen

## Kontext
Die WG hat ein Gemälde „Die Netten von Oben“ (Spraylack auf OSB). Die Seite soll danach aussehen und die Haltung der WG zeigen.

## Entscheidung
Farben, Formen und Texturen kommen aus dem Gemälde (siehe `docs/DESIGN.md`). Das Logo ist eine eigene SVG-Zeichnung, kein Foto und kein Fremdmaterial. Design-Tokens liegen als CSS-Variablen in `web/src/styles/tokens.css`.

## Folgen
- Einheitlicher Look über CSS-Variablen.
- Starke Kontraste und dicke Konturen müssen auf Lesbarkeit geprüft werden (AA).
