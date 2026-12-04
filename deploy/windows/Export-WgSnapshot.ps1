<#
.SYNOPSIS
    Erstellt auf dem Server den Nur-Lese-Schnappschuss des WG-Intranets (ADR 0012) und packt ihn als ZIP.

.DESCRIPTION
    Läuft auf dem Server mit der App (z. B. FS01), als Administrator. Meist vom Host aus per
    PowerShell Direct gestartet (Invoke-Command -VMName FS01 -FilePath ...).

    1. Findet das aktive Release über den physischen Pfad der IIS-Site.
    2. Ruft server\export.js aus diesem Release mit Node auf: liest die Datenbank nur lesend,
       schreibt daten\*.json und die benutzten Bilder (ohne Standortdaten) nach -SnapshotDir.
    3. Packt den Ordner als ZIP; der Pfad des ZIPs ist die Ausgabe.

    Enthält keine Tokens, Hashes oder Secrets (siehe server\export.js und dessen Tests).
#>
[CmdletBinding()]
param(
    [string]$DataDir = 'D:\AppData\wg-intranet\data',
    [string]$SnapshotDir = 'D:\AppData\wg-intranet\snapshot',
    [string]$SiteName = 'wg-intranet',
    [string]$NodeExe
)

$ErrorActionPreference = 'Stop'
if (-not $NodeExe) { $NodeExe = Join-Path $env:ProgramFiles 'nodejs\node.exe' }
if (-not (Test-Path $NodeExe)) { throw "Node.js nicht gefunden: $NodeExe" }

Import-Module WebAdministration
$release = [Environment]::ExpandEnvironmentVariables((Get-ItemProperty "IIS:\Sites\$SiteName").physicalPath)
$export = Join-Path $release 'server\export.js'
if (-not (Test-Path $export)) {
    throw "Das aktive Release ($release) kann noch keinen Schnappschuss: server\export.js fehlt. Zuerst ein aktuelles Release ausrollen."
}

& $NodeExe --experimental-sqlite --no-warnings $export --data-dir $DataDir --out $SnapshotDir --apps (Join-Path $release 'apps.json') |
    ForEach-Object { Write-Information $_ -InformationAction Continue }
if ($LASTEXITCODE -ne 0) { throw "Export fehlgeschlagen (Exit-Code $LASTEXITCODE)." }

$zip = "$SnapshotDir.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $SnapshotDir '*') -DestinationPath $zip
Write-Output $zip
