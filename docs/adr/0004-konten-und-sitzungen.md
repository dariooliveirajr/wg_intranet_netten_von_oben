# 0004: Konten nur per CLI, Sitzungen als signierte Cookies
Status: ersetzt durch [0009](0009-offenes-posten-ohne-konten.md)

## Kontext
Das WLAN ist privat, aber Gäste können beitreten. Lesen soll jede:r im WLAN können, Schreiben nur Bewohner:innen.

## Entscheidung
Konten legt nur `npm run user:add` an. Passwörter mit scrypt. Sitzungen sind HMAC-signierte Cookies (`HttpOnly`, `SameSite=Lax`) mit Ablauf nach 14 Tagen.

## Folgen
- Keine Registrierungsseite, kein offenes Einfallstor.
- Neue Mitbewohner:innen brauchen Zugriff auf die Server-Konsole oder den Container.
- Kein TLS: Passwörter laufen unverschlüsselt durchs WLAN. Für den Heimgebrauch akzeptiert; Reverse-Proxy mit TLS ist später nachrüstbar.
