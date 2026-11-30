# 0001: Ein Node-Prozess liefert API und React-App
Status: angenommen

## Kontext
Das Intranet läuft auf einem Heimserver für wenige Personen. Gewünscht sind Node und React.

## Entscheidung
Ein einziger Node-Prozess stellt die JSON-API bereit und liefert die gebauten React-Dateien aus. Es gibt keinen getrennten Frontend-Server.

## Folgen
- Ein Port, eine Konfiguration, einfaches Deployment und kein CORS.
- Beim Entwickeln wird das Frontend neu gebaut (`--watch`), kein Hot-Reload.
