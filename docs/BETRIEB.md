# Betriebshandbuch

Betrieb des WG-Intranets auf dem WG-Server. Standard ist Docker Compose, Kubernetes ist optional (siehe ADR 0007 und 0008).

## Status der Prüfung
Dockerfile, Compose-Datei, Kubernetes-Manifeste und Workflows wurden in der Entwicklungsumgebung nur auf YAML-Syntax geprüft. Es gab dort weder Docker-Daemon noch Netzwerk noch Cluster. Das Image wurde **nicht gebaut**, die Manifeste **nicht angewendet**, die Workflows **nicht auf GitHub ausgeführt**. Beim ersten echten Lauf kann etwas nachgebessert werden müssen.

**Offener Punkt: Lockfile.** Im Repository liegt noch keine `package-lock.json`. Das Dockerfile und die CI fallen deshalb auf `npm install` zurück. Bitte einmal lokal `npm install` ausführen und die `package-lock.json` committen. Danach wird automatisch `npm ci` verwendet und Builds sind reproduzierbar.

## Erster Start (Docker Compose)
Voraussetzung: Docker mit Compose-Plugin auf dem Server.

```sh
git clone https://github.com/dariooliveirajr/wg-intranet.git && cd wg-intranet
docker compose -f deploy/docker-compose.yml up -d --build     # lokal bauen
# oder das fertige Image aus der Registry:
docker compose -f deploy/docker-compose.yml up -d
docker compose -f deploy/docker-compose.yml ps                 # Status "healthy" abwarten
curl http://localhost:8080/api/health                          # {"ok":true}
```

Ist das Image privat, vorher `docker login ghcr.io` mit einem Token (Recht `read:packages`).

Die Daten (SQLite-Datei `wg.db`, `secret`, `uploads/`) liegen im benannten Volume `wg-daten` (im Container `/data`). `apps.json` ist schreibgeschützt eingebunden: Datei im Repository bearbeiten, der Server liest sie bei jeder Anfrage, ein Neustart ist nicht nötig.

## Windows Server unter IIS (ADR 0010)
Zweiter Betriebsweg ohne Docker: Node.js läuft unter IIS, gestartet vom HttpPlatformHandler.

| | Pfad / Wert |
|---|---|
| Code (pro Release ein Ordner) | `D:\Apps\wg-intranet\releases\<Zeitstempel>-<Commit>` |
| Daten (`wg.db`, `secret`, `uploads/`) | `D:\AppData\wg-intranet\data` |
| Node-Logs | `D:\AppData\wg-intranet\logs\node_*.log` |
| Konfiguration, Passwort | Umgebungsvariablen des App-Pools `wg-intranet` |

Server einrichten (einmalig, Homelab-Repository): `scripts/fs01/Install-LabWebHost.ps1`.

Release bauen und einspielen:
```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\windows\New-WgRelease.ps1      # Tests, Build, ZIP in release\
# ZIP auf den Server kopieren, dort als Administrator:
.\Install-WgRelease.ps1 -ZipPath D:\Apps\wg-intranet\incoming\wg-intranet-<id>.zip
```
`Install-WgRelease.ps1` schaltet nur um, wenn `/api/health` antwortet, sonst zurück auf das vorherige Release.

Rollback von Hand: `Set-ItemProperty IIS:\Sites\wg-intranet -Name physicalPath -Value <alter Release-Ordner>`, dann `Restart-WebAppPool wg-intranet`.

Hinweis: Hinter IIS kommen alle Anfragen von `127.0.0.1`, die Limits pro IP gelten gemeinsam (deshalb dort erhöht).

## Nur-Lese-Ansicht für Freund:innen (ADR 0012)
Ein Schnappschuss von Blog und Vorschlägen (mit Fotos, ohne Standortdaten) liegt auf Cloudflare Pages, sichtbar nur mit dem gemeinsamen Passwort (Passwortseite vor allem anderen, `deploy/cloudflare/lesesperre.js`, ADR 0012 Nachtrag). Das Passwort steht nicht im Repository, nur sein Hash; sagt es Freund:innen persönlich. Mitmachen geht weiter nur im WLAN.

**Einmalig bei Cloudflare** (kostenloses Konto):
1. *Workers & Pages* → *Create* → *Pages* → *Direct Upload*, Projektname `wg-netten-von-oben` (oder ein anderer, dann `-ProjectName` mitgeben). Produktionszweig `main`.
2. Passwort: ohne weiteres Zutun gilt das Passwort, dessen Hash in `deploy/cloudflare/lesesperre.js` steht. Ein anderes: im Pages-Projekt *Settings → Variables and Secrets* → Secret `WG_LESE_PASSWORT` (Production und Preview), danach neu veröffentlichen. Alle bisherigen Anmeldungen verfallen dann.
3. Cloudflare Access wird nicht mehr gebraucht. War es eingerichtet: *Zero Trust → Access → Applications* → die App für `wg-netten-von-oben.pages.dev` löschen, sonst kommt vor der Passwortseite noch die Mail-Code-Abfrage.
4. *My Profile → API Tokens*: Token mit nur **Account → Cloudflare Pages → Edit**. Dazu die *Account ID* notieren. Beides nie ins Repository.

**Veröffentlichen** (Windows, siehe unten; auf Linux entsprechend mit `npm run export` und `npm run build:readonly`):
```powershell
# auf dem Server (App läuft, Release mit server\export.js):
.\deploy\windows\Export-WgSnapshot.ps1          # → D:\AppData\wg-intranet\snapshot.zip
# auf dem Build-Rechner, ZIP dorthin kopiert:
$env:CLOUDFLARE_API_TOKEN = '...'; $env:CLOUDFLARE_ACCOUNT_ID = '...'
.\deploy\windows\Publish-WgSnapshot.ps1 -SnapshotZip .\snapshot.zip
```
Im Homelab macht das `scripts/host/Publish-WgSnapshot.ps1` in einem Schritt und auf Wunsch täglich.

**Prüfen:** Adresse im privaten Fenster öffnen → Passwortseite „Die Netten von Oben“ (auch `/daten/posts.json` zeigt nur sie) → falsches Passwort wird abgewiesen → mit dem richtigen Startseite mit Stempel „Nur Lesezugriff“, Fotos sichtbar, kein „Beitrag schreiben“, im Footer der Stand.

**Jemanden aussperren:** Passwort ändern (Secret `WG_LESE_PASSWORT`, neu veröffentlichen) und das neue nur den anderen sagen. Alte Anmeldungen verfallen sofort.

## Moderation statt Nutzerkonten
Es gibt keine Konten (ADR 0009). Alle im WLAN, auch Gäste, schreiben ohne Anmeldung, Beiträge sind sofort sichtbar. Zum Löschen oder Ändern fremder Beiträge gibt es die Moderation mit einem gemeinsamen Passwort. Sie ist nur an, wenn `WG_ADMIN_PASSWORD` gesetzt ist:

```sh
WG_ADMIN_PASSWORD='ein-langes-passwort' docker compose -f deploy/docker-compose.yml up -d
```
Dann erscheint im Footer der Link „Moderation“. Mit dem Passwort melden sich Moderator:innen an (14 Tage Sitzung) und sehen an jedem Beitrag Bearbeiten und Löschen. Wird das Passwort geändert, verfallen alle Moderations-Sitzungen. Bei Kubernetes: `kubectl -n wg-intranet create secret generic wg-moderation --from-literal=password='...'` und `rollout restart`.

Ohne gesetztes Passwort kann niemand fremde Beiträge löschen, außer direkt in der Datenbank. Setze es also vor dem Start in der WG.

**Spam und Missbrauch:** Jede Person im WLAN kann posten. Der Schutz sind Limits pro IP (Standard 10 Beiträge und 30 Bilder pro Stunde, `WG_POSTS_PRO_STUNDE`, `WG_UPLOADS_PRO_STUNDE`; Vorschläge und Kommentare zählen zu den Beiträgen, Stimmen haben ein eigenes Limit von 300 pro Stunde, `WG_STIMMEN_PRO_STUNDE`) und eine Obergrenze für den Upload-Ordner (500 MB, `WG_UPLOAD_MAX_MB`, danach Status 507). Die Limits zählen im Speicher und werden bei einem Neustart zurückgesetzt. Sehen alle Geräte durch Proxy oder NAT dieselbe IP, gelten sie gemeinsam; dann die Werte erhöhen. Moderiert wird nachträglich.

**Bearbeiten ohne Konto:** Wer schreibt, bekommt einen geheimen Bearbeitungstoken, der im Browser gespeichert wird (mit Link `/beitrag/<slug>#bearbeiten=<token>` auf andere Geräte übertragbar). Ist er weg, hilft nur die Moderation. Beiträge aus der Zeit vor den Konten (Migration) haben keinen Token und sind nur per Moderation änderbar. Alte Entwürfe bleiben unsichtbar in der Datenbank (`published = 0`); wer sie veröffentlichen will: `UPDATE posts SET published = 1 WHERE id = ...`. Bilder gelöschter Beiträge bleiben in `uploads/`, bei Bedarf manuell aufräumen.

**Datenbank-Migration:** Beim ersten Start mit der neuen Version wird `wg.db` automatisch auf `user_version` 2 umgebaut (Tabelle `users` entfällt, Autornamen bleiben erhalten). Das ist nicht rückgängig zu machen: vorher ein Backup machen.

## Zugriff im WLAN
- Per IP: `http://<server-ip>:8080`. Dem Server im Router eine feste IP (DHCP-Reservierung) geben.
- Per Namen: im Router einen lokalen DNS-Eintrag anlegen (z. B. `wg.local` oder `intranet.wg` auf die Server-IP). Viele Router (Fritz!Box: Heimnetz > Netzwerk > Netzwerkverbindungen > Gerät > Hostname) vergeben den Namen automatisch, z. B. `server.fritz.box`.
- Alternativ mDNS: auf dem Server `avahi-daemon` installieren (`sudo apt install avahi-daemon`), der Server ist dann als `<hostname>.local` erreichbar. Android-Geräte lösen `.local` nicht immer auf.
- Port 80 statt 8080: in `deploy/docker-compose.yml` `"80:8080"` eintragen.

**Kein TLS:** Das Intranet spricht nur HTTP, das Moderationspasswort, Bearbeitungstokens und Sitzungs-Cookies laufen unverschlüsselt durchs WLAN. Es ist nur für das private WG-Netz gedacht. Nicht ins Internet freigeben (kein Port-Forwarding am Router). Für Zugriff von außen ein VPN (z. B. WireGuard) nutzen oder einen Reverse-Proxy mit TLS davorsetzen.

## Backup
Wichtig sind `wg.db`, `secret` (signiert die Moderations-Sitzungen) und `uploads/`.

Konsistent im laufenden Betrieb, mit dem SQLite-Backup (braucht `sqlite3` auf dem Host):
```sh
mkdir -p backup && DATA=$(docker volume inspect wg-intranet_wg-daten -f '{{ .Mountpoint }}')
sudo sqlite3 "$DATA/wg.db" ".backup 'backup/wg.db'"
sudo cp "$DATA/secret" backup/ && sudo cp -a "$DATA/uploads" backup/
```
(Der Volume-Name lautet `<Projektname>_wg-daten`, hier `wg-intranet_wg-daten`; prüfen mit `docker volume ls`.)

Einfacher und ebenfalls konsistent: Container stoppen und das Volume sichern.
```sh
docker compose -f deploy/docker-compose.yml stop
docker run --rm -v wg-intranet_wg-daten:/data:ro -v "$PWD":/backup debian:stable-slim \
  tar czf /backup/wg-daten-$(date +%F).tar.gz -C /data .
docker compose -f deploy/docker-compose.yml start
```
Wiederherstellen: Container stoppen, Archiv per `tar xzf ... -C <Volume>` zurückspielen, Besitzer `1000:1000` setzen, starten. Backups regelmäßig z. B. per Cronjob und auf eine externe Platte kopieren.

Kubernetes: Deployment auf 0 skalieren (`kubectl -n wg-intranet scale deploy/wg-intranet --replicas=0`), PVC sichern, wieder auf 1 skalieren.

## Update
Automatisch: Push auf `main` löst `cd.yml` aus (Image bauen, pushen, auf dem Server neu starten, Smoke-Test).

Manuell:
```sh
git pull
docker compose -f deploy/docker-compose.yml pull     # oder: up -d --build
docker compose -f deploy/docker-compose.yml up -d
```
Die Daten im Volume bleiben erhalten. Vor größeren Updates ein Backup machen.

## CD: Self-hosted Runner einrichten
Der Deploy-Job läuft auf einem Runner **auf dem WG-Server** (Label `wg-server`), weil der Server nicht aus dem Internet erreichbar ist.

1. Auf GitHub: Repository > Settings > Actions > Runners > New self-hosted runner > Linux (x64 oder arm64).
2. Auf dem Server einen eigenen Nutzer anlegen, der Docker nutzen darf: `sudo adduser --disabled-password ghrunner && sudo usermod -aG docker ghrunner`.
3. Als dieser Nutzer die angezeigten Befehle ausführen (herunterladen, entpacken, `./config.sh --url https://github.com/dariooliveirajr/wg-intranet --token <TOKEN> --labels wg-server`).
4. Als Dienst einrichten: `sudo ./svc.sh install ghrunner && sudo ./svc.sh start`.
5. Prüfen: In den Runner-Einstellungen steht der Runner als „Idle“ mit den Labels `self-hosted`, `wg-server`.
6. Ein Klon des Repositorys wird vom Workflow selbst ausgecheckt, nichts weiter nötig. Für `DEPLOY_TARGET=k8s` muss `kubectl` auf dem Server installiert und für den Runner-Nutzer konfiguriert sein (`~/.kube/config`).

**Sicherheit:** Ein self-hosted Runner führt den Code der Workflows auf dem Server aus. Daher nur für dieses **private** Repository verwenden, nie für ein öffentliches. Unter Settings > Actions > General „Fork pull request workflows“ nicht für externe Mitwirkende freigeben, keine Forks zulassen. Den Runner-Nutzer nicht in `sudo` aufnehmen. Der Docker-Zugriff entspricht faktisch Root-Rechten, deshalb nur vertrauenswürdige Personen als Schreibberechtigte eintragen. Der Deploy-Job läuft nur bei Push auf `main` und Tags, nicht bei Pull Requests.

## Secrets und Variablen
| Name | Art | Zweck |
|---|---|---|
| `GITHUB_TOKEN` | automatisch | Login bei ghcr.io zum Pushen und Ziehen des Images, keine Einrichtung nötig |
| `DEPLOY_TARGET` | Repository-Variable (optional) | `compose` (Standard) oder `k8s` |

Das Image `ghcr.io/dariooliveirajr/wg-intranet` ist standardmäßig privat. Der Server zieht es mit dem Token des Workflow-Laufs. Für manuelle Updates `docker login ghcr.io` mit einem persönlichen Token (`read:packages`) oder das Paket öffentlich stellen. Weitere Secrets sind nicht nötig.

## Rollback
Jeder Lauf auf `main` erzeugt ein Image mit Tag `sha-<7 Zeichen>` (zusätzlich `latest`, bei Tags `v*` die Version). Zurück auf eine frühere Version, z. B. `sha-1a2b3c4` (zu finden unter GitHub > Packages oder im Actions-Log):

```sh
WG_IMAGE=ghcr.io/dariooliveirajr/wg-intranet:sha-1a2b3c4 docker compose -f deploy/docker-compose.yml up -d
```
Kubernetes: `kubectl -n wg-intranet rollout undo deployment/wg-intranet` oder `kubectl -n wg-intranet set image deployment/wg-intranet wg-intranet=ghcr.io/dariooliveirajr/wg-intranet:sha-1a2b3c4`.

Datenbankänderungen werden nicht automatisch zurückgerollt. Bei Schemaänderungen vor dem Update ein Backup machen. Beachte: Der nächste Push auf `main` überschreibt den Rollback wieder, daher den fehlerhaften Commit auf `main` per `git revert` zurücknehmen.

## Fehlersuche
| Symptom | Prüfen |
|---|---|
| Seite nicht erreichbar | `docker compose -f deploy/docker-compose.yml ps` und `logs --tail 100`; Firewall des Servers (Port 8080); richtige IP? |
| Container „unhealthy“ | `docker inspect --format '{{json .State.Health}}' wg-intranet`; Logs lesen; `curl localhost:8080/api/health` auf dem Server |
| `EACCES` auf `/data` | Besitzer des Volumes muss UID 1000 sein: `docker compose run --rm --user root --entrypoint chown wg-intranet -R 1000:1000 /data` |
| Neue App erscheint nicht | `apps.json` auf gültiges JSON prüfen; bei Kubernetes ConfigMap anwenden und `rollout restart` |
| Moderation abgemeldet nach Update | Datei `secret` im Volume fehlt oder `WG_ADMIN_PASSWORD` wurde geändert |
| Kein Link „Moderation“ im Footer | `WG_ADMIN_PASSWORD` im Container gesetzt? (`docker compose exec wg-intranet printenv WG_ADMIN_PASSWORD`) |
| Beiträge werden mit 429 abgewiesen | Limit pro IP erreicht oder alle Geräte teilen eine IP; Werte erhöhen oder warten |
| Bilder-Upload meldet „Speicher voll“ (507) | `uploads/` aufräumen oder `WG_UPLOAD_MAX_MB` erhöhen |
| CD-Job bleibt „Queued“ | Runner offline? `sudo ./svc.sh status`; Label `wg-server` vorhanden? |
| `pull access denied` | `docker login ghcr.io`; Paketrechte prüfen |
| Smoke-Test schlägt fehl | Log des Deploy-Jobs, danach `docker compose logs`; Port 8080 vom Host belegt? |
| Build bricht bei `npm` ab | Lockfile fehlt oder veraltet, siehe oben; Node-Version (>= 22.5) prüfen |
| Kubernetes-Pod `Pending` | PVC gebunden? `kubectl -n wg-intranet get pvc,events` |
