<#
.SYNOPSIS
    Baut ein Release-Paket (ZIP) des WG-Intranets für Windows Server / IIS.

.DESCRIPTION
    Läuft auf dem Build-Rechner (Entwickler-PC oder CI), im Repository:

        powershell -ExecutionPolicy Bypass -File .\deploy\windows\New-WgRelease.ps1

    1. Abhängigkeiten (npm ci, ohne Lockfile npm install), Tests, Frontend-Build
    2. Paket mit nur dem, was zur Laufzeit gebraucht wird: server\ (ohne Tests), web\dist\,
       apps.json, package.json (wegen "type": "module"), web.config aus deploy\windows, version.txt.
       Keine node_modules: der Server nutzt nur Node-Bordmittel.
    3. ZIP nach <OutDir>\wg-intranet-<Zeitstempel>-<Commit>.zip; der Pfad ist die Ausgabe.

    Release-Id: Zeitstempel und Commit, "-dirty" bei nicht committeten Änderungen. So ist jedes
    Release eindeutig und auf einen Commit zurückführbar (ADR 0010).
#>
[CmdletBinding()]
param(
    [string]$OutDir = 'release',
    [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Push-Location $repo
try {
    $commit = (git rev-parse --short HEAD).Trim()
    $dirty = if (git status --porcelain) { '-dirty' } else { '' }
    $id = '{0:yyyyMMdd-HHmmss}-{1}{2}' -f (Get-Date), $commit, $dirty

    if (Test-Path 'package-lock.json') { npm ci } else { npm install }
    if ($LASTEXITCODE -ne 0) { throw 'npm install/ci fehlgeschlagen.' }
    if (-not $SkipTests) {
        npm test
        if ($LASTEXITCODE -ne 0) { throw 'Tests fehlgeschlagen, kein Release.' }
    }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Build fehlgeschlagen.' }

    $staging = Join-Path ([IO.Path]::GetTempPath()) "wg-release-$id"
    if (Test-Path $staging) { Remove-Item $staging -Recurse -Force }
    New-Item -Path "$staging\server", "$staging\web" -ItemType Directory -Force | Out-Null
    Get-ChildItem 'server' -File | Where-Object { $_.Name -notlike '*.test.js' -and $_.Name -ne 'testutil.js' } |
        Copy-Item -Destination "$staging\server"
    Copy-Item 'web\dist' -Destination "$staging\web\dist" -Recurse
    Copy-Item 'apps.json', 'package.json' -Destination $staging
    Copy-Item 'deploy\windows\web.config' -Destination $staging
    Set-Content -Path "$staging\version.txt" -Value $id -Encoding ASCII

    New-Item -Path $OutDir -ItemType Directory -Force | Out-Null
    $zip = Join-Path (Resolve-Path $OutDir) "wg-intranet-$id.zip"
    Compress-Archive -Path "$staging\*" -DestinationPath $zip -Force
    Remove-Item $staging -Recurse -Force
    Write-Output $zip
}
finally {
    Pop-Location
}
