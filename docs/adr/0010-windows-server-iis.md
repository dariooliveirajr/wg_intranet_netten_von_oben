# 0010: Zusätzlicher Betrieb auf Windows Server unter IIS
Status: angenommen

## Kontext
Das Intranet soll auch im Windows-Server-Homelab laufen (Windows Server 2022, kein Linux-Server). Das Docker-Image ist ein Linux-Image: Container nutzen den Kernel des Hosts. Windows Server startet nur Windows-Container direkt; Linux-Container bräuchten dort eine Linux-VM. Der Server hat dafür zu wenig RAM und Platz.

## Entscheidung
- Zweiter Betriebsweg neben Docker/Kubernetes: **Node.js direkt unter IIS**. Das IIS-Modul **HttpPlatformHandler** startet `node server\index.js`, startet es nach einem Absturz neu und leitet die Anfragen an den von IIS vergebenen Port weiter (`deploy/windows/web.config`).
- **Release-Paket statt Image:** `deploy/windows/New-WgRelease.ps1` baut nach Tests und Build ein ZIP mit `server/`, `web/dist/`, `apps.json`, `package.json`, `web.config`, `version.txt`. Keine `node_modules`: der Server nutzt nur Node-Bordmittel.
- **Einspielen mit Rollback:** `deploy/windows/Install-WgRelease.ps1` entpackt nach `releases\<Zeitstempel>-<Commit>`, schaltet die IIS-Site um, prüft `/api/health` und schaltet bei Fehler zurück. Die letzten Releases bleiben als Reserve.
- **Code und Daten getrennt:** Daten (`wg.db`, `secret`, `uploads/`) liegen in `DATA_DIR` außerhalb der Releases.
- **Konfiguration und Passwort** als Umgebungsvariablen des IIS-App-Pools, nicht im Repository.
- Den Server selbst (Node, HttpPlatformHandler, App-Pool, Site, Ordner, Rechte) richtet das Homelab-Repository ein (`scripts/fs01/Install-LabWebHost.ps1`).

## Folgen
- Gleicher Code, zwei Deploy-Konfigurationen (Linux-Container, Windows/IIS).
- Hinter IIS kommen alle Anfragen von `127.0.0.1`. Die Limits pro IP gelten damit für alle gemeinsam und sind dort erhöht. Saubere Lösung (offen): die von IIS weitergereichte Client-IP auswerten.
- Später automatisch: ein self-hosted Runner auf dem Windows-Server führt dieselben zwei Skripte aus.
