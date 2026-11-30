# 0003: esbuild statt Vite, eigener kleiner Router
Status: angenommen

## Kontext
Vite und `react-router` waren in der Entwicklungsumgebung nicht verfügbar. esbuild ist ein einzelnes Binary und kann JSX bündeln.

## Entscheidung
`scripts/build.mjs` bündelt `web/src/main.jsx` mit esbuild nach `web/dist`. Das Routing übernimmt ein kleiner eigener Router auf der History-API.

## Folgen
- Weniger Abhängigkeiten, schneller Build.
- Kein Hot-Module-Reload und kein Router-Ökosystem; für fünf Seiten ausreichend.
