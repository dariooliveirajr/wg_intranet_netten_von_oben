# 0002: Backend ohne Framework, Daten in SQLite
Status: angenommen

## Kontext
Beim Entwickeln waren keine npm-Pakete wie Express installierbar (Netzwerk gesperrt). Node 22 bringt `http`, `node:sqlite`, `node:crypto` und `node:test` mit.

## Entscheidung
Das Backend nutzt nur Node-Bordmittel: eigener kleiner Router auf `node:http`, `node:sqlite` für Daten, `node:test` für Tests.

## Folgen
- Keine Abhängigkeiten und keine Sicherheitsupdates im Backend außer Node selbst.
- `node:sqlite` ist in Node 22 experimentell; das Dockerfile pinnt die Node-Version.
- Ein Wechsel auf Express oder Fastify bleibt möglich, da der Router klein und gekapselt ist.
