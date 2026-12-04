# 0011: Vorschläge mit anonymen Stimmen und Diskussion
Status: angenommen

## Kontext
Ideen für die WG und das Intranet gingen bisher in Gesprächen oder Chats unter. Gewünscht ist ein Bereich wie die Issues bei GitHub: Vorschläge sammeln, per Klick nach oben stimmen, damit das Wichtigste oben steht, und darunter diskutieren. Es gibt keine Konten (ADR 0009), also auch keine Identität, an die man eine Stimme binden könnte.

## Entscheidung
- Neue Seiten `/vorschlaege` (Liste), `/vorschlaege/neu` und `/vorschlaege/:id` (Vorschlag mit Diskussion), API unter `/api/suggestions` (siehe DESIGN.md). Neue Tabellen in Migration 3: `suggestions`, `suggestion_votes`, `suggestion_comments`.
- Vorschläge und Kommentare funktionieren wie Blogbeiträge: frei gewählter Name, einmaliger Bearbeitungstoken (nur der Hash wird gespeichert), Moderation darf alles. Kommentare sind Markdown wie Beiträge (ADR 0005).
- **Stimmen:** Jeder Browser erzeugt beim ersten Bedarf eine zufällige Stimmkennung (24 Bytes, base64url) und hält sie im `localStorage` (`wg-stimmkennung`). Sie geht als Header `X-Voter-Id` mit; der Server speichert nur einen Hash. Eine Stimme pro Kennung und Vorschlag (Primärschlüssel), setzen und zurücknehmen sind idempotent (`PUT`/`DELETE .../vote`). Wer einen Vorschlag macht, stimmt automatisch dafür.
- Status: `offen`, `geplant`, `erledigt`, `abgelehnt`. Die ersten beiden gelten als offen (Reiter „Offen“), die anderen als geschlossen. Setzen dürfen die Person mit dem Token und die Moderation. Jeder Wechsel wird als Eintrag in der Diskussion festgehalten (`kind = 'status'`); diese Einträge kann nur die Moderation entfernen.
- Sortierung: meiste Stimmen (Standard), neueste, meiste Kommentare; dazu Textsuche.
- Limits: Vorschläge und Kommentare zählen zum Beitragslimit pro IP, Stimmen haben ein eigenes (Standard 300 pro Stunde, `WG_STIMMEN_PRO_STUNDE`).

## Folgen
- Abstimmen geht mit einem Klick, ohne Anmeldung, und eine Person stimmt im normalen Gebrauch nur einmal ab.
- Die Zählung ist **nicht fälschungssicher**: Wer den `localStorage` löscht, einen privaten Tab oder ein zweites Gerät nimmt oder die API direkt mit neuen Kennungen aufruft, kann mehrfach stimmen. Für eine WG, in der sich alle kennen, ist das akzeptiert; das Stimmenlimit pro IP bremst nur grobe Automatik. Die Zahl ist ein Stimmungsbild, keine Wahl.
- Ist der `localStorage` gesperrt, gilt die Kennung nur bis zum Neuladen; die eigene Stimme wird danach nicht mehr als „gestimmt“ angezeigt.
- Wer abgestimmt hat, ist nirgends sichtbar und auch für die Moderation nicht feststellbar.
- Geht der Token verloren, kann nur noch die Moderation den Vorschlag ändern, den Status setzen oder löschen.
