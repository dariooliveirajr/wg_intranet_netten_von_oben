# 0008: Branch-Strategie und CI/CD
Status: angenommen

## Kontext
Die Entwicklung soll später nachvollziehbar sein.

## Entscheidung
- Branches `feat/*`, `fix/*`, `docs/*`, Merge mit `--no-ff` nach `main`, Conventional Commits.
- GitHub Actions: `ci.yml` (Build und Tests bei Push und Pull Request), `cd.yml` (Image bauen, in die GitHub Container Registry pushen, Deployment per self-hosted Runner auf dem WG-Server).
- Jede wichtige Entscheidung bekommt ein ADR.

## Folgen
- Das CD braucht einen self-hosted Runner im WG-Netz.
- Die Merge-Commits dokumentieren die Entwicklungsschritte.
