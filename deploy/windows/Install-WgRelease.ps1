<#
.SYNOPSIS
    Spielt ein Release-ZIP auf dem Windows-Server ein: neuer Release-Ordner, Umschalten, Healthcheck,
    bei Fehler automatisches Zurückschalten (Rollback).

.DESCRIPTION
    Läuft AUF DEM SERVER als Administrator (per PowerShell Remoting oder vom self-hosted Runner):

        .\Install-WgRelease.ps1 -ZipPath D:\Apps\wg-intranet\incoming\wg-intranet-<id>.zip

    1. Entpacken nach <AppRoot>\releases\<id> (Code ist getrennt von den Daten in DATA_DIR)
    2. IIS-Site auf den neuen Ordner umstellen, App-Pool neu starten
    3. Healthcheck GET <HealthUrl>, bis {"ok":true} oder Zeitüberschreitung
    4. Fehlgeschlagen: zurück auf das vorherige Release, Fehler mit dem Ende des Node-Logs
    5. Erfolgreich: alte Releases aufräumen, die neuesten <Keep> bleiben (Rollback-Reserve)

    Voraussetzung: Node, HttpPlatformHandler, App-Pool und Site sind eingerichtet
    (Homelab-Repo: scripts/fs01/Install-LabWebHost.ps1).
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory, Position = 0)]
    [string]$ZipPath,

    [string]$SiteName = 'wg-intranet',
    [string]$AppRoot = 'D:\Apps\wg-intranet',
    [string]$LogDir = 'D:\AppData\wg-intranet\logs',
    [string]$HealthUrl = 'http://localhost/api/health',
    [int]$TimeoutSec = 60,
    [int]$Keep = 5
)

$ErrorActionPreference = 'Stop'
Import-Module WebAdministration

function Test-WgHealth {
    param([string]$Url, [int]$Seconds)
    $until = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $until) {
        try {
            $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
            if ($r.StatusCode -eq 200 -and ($r.Content | ConvertFrom-Json).ok) { return $true }
        }
        catch { Start-Sleep -Seconds 2 }
    }
    $false
}

$id = [IO.Path]::GetFileNameWithoutExtension($ZipPath) -replace '^wg-intranet-', ''
$releases = Join-Path $AppRoot 'releases'
$target = Join-Path $releases $id

# 1. Entpacken
if (Test-Path $target) { Remove-Item $target -Recurse -Force }
Expand-Archive -Path $ZipPath -DestinationPath $target
Write-Output "Release $id entpackt nach $target."

# 2. Umschalten
$sitePath = "IIS:\Sites\$SiteName"
$previous = (Get-ItemProperty $sitePath).physicalPath
Set-ItemProperty $sitePath -Name physicalPath -Value $target
Restart-WebAppPool -Name $SiteName
Write-Output "Site '$SiteName' zeigt jetzt auf $id (vorher: $(Split-Path $previous -Leaf))."

# 3./4. Healthcheck, sonst Rollback
if (Test-WgHealth -Url $HealthUrl -Seconds $TimeoutSec) {
    Write-Output "Healthcheck ok: $HealthUrl"
}
else {
    Set-ItemProperty $sitePath -Name physicalPath -Value $previous
    Restart-WebAppPool -Name $SiteName
    $log = Get-ChildItem $LogDir -Filter 'node*' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1
    $tail = if ($log) { (Get-Content $log.FullName -Tail 20) -join "`n" } else { '(kein Node-Log gefunden)' }
    throw "Healthcheck fehlgeschlagen, zurück auf $(Split-Path $previous -Leaf). Letzte Log-Zeilen:`n$tail"
}

# 5. Aufräumen: aktuelles und vorheriges Release nie löschen
$protect = @($target, $previous) | ForEach-Object { $_.TrimEnd('\') }
Get-ChildItem $releases -Directory |
    Where-Object { $_.Name -ne '000-placeholder' -and $protect -notcontains $_.FullName.TrimEnd('\') } |
    Sort-Object Name -Descending | Select-Object -Skip ([Math]::Max($Keep - 2, 0)) |
    ForEach-Object { Remove-Item $_.FullName -Recurse -Force; Write-Output "Altes Release entfernt: $($_.Name)" }
