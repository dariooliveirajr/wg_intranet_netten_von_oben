# 0005: Markdown wird zu React-Elementen gerendert
Status: angenommen

## Kontext
Beiträge sollen Überschriften, Listen, Links und Bilder enthalten, ohne XSS-Risiko.

## Entscheidung
Ein eigener kleiner Markdown-Parser erzeugt React-Elemente. Rohes HTML wird als Text angezeigt. Links erlauben nur `http`, `https`, `mailto` und relative Pfade.

## Folgen
- Kein `dangerouslySetInnerHTML`.
- Nur ein Teil von Markdown wird unterstützt (Überschriften, Absätze, fett, kursiv, Code, Zitate, Listen, Links, Bilder, Trennlinie).
