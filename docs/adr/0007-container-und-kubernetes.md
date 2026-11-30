# 0007: Betrieb mit Docker Compose, Kubernetes optional
Status: angenommen

## Kontext
Der Server der WG nutzt Docker und kann Kubernetes (zum Beispiel k3s) betreiben.

## Entscheidung
Standardbetrieb ist ein Container per Docker Compose mit einem Volume für `data/`. Für Kubernetes liegen Manifeste in `deploy/k8s/` (Deployment mit einer Replik, PVC, Service, optional Ingress).

## Folgen
- Genau eine Replik: SQLite erlaubt keine parallelen Schreiber auf mehreren Pods.
- Beide Wege nutzen dasselbe Image.
- Die Manifeste wurden in der Entwicklungsumgebung nicht gegen einen Cluster getestet.
