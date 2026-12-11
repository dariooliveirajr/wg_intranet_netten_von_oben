<#
.SYNOPSIS
    Baut aus einem Schnappschuss die Nur-Lese-Ansicht und lädt sie zu Cloudflare Pages hoch (ADR 0012).

.DESCRIPTION
    Läuft auf dem Build-Rechner (Entwickler-PC oder Hyper-V-Host), im Repository:

        $env:CLOUDFLARE_API_TOKEN = '...'      # nur für diesen Prozess, nie ins Repo
        $env:CLOUDFLARE_ACCOUNT_ID = '...'
        powershell -ExecutionPolicy Bypass -File .\deploy\windows\Publish-WgSnapshot.ps1 -SnapshotZip C:\temp\snapshot.zip

    1. Entpackt das ZIP aus Export-WgSnapshot.ps1 in einen temporären Ordner.
    2. npm ci (falls node_modules fehlt), dann node scripts\build.mjs --readonly --snapshot <Ordner>
       → web\dist-readonly (App im Nur-Lese-Modus, Daten, Bilder, _headers, robots.txt).
    3. npx wrangler pages deploy web\dist-readonly (Wrangler in fester Version, nicht im Lockfile).

    Wer die Seite sehen darf, regelt das Passwort in web\dist-readonly\_worker.js (deploy\cloudflare\_worker.js,
    siehe docs\BETRIEB.md). Der Upload nimmt die Datei automatisch mit.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$SnapshotZip,
    [string]$ProjectName = 'wg-netten-von-oben',
    [string]$Branch = 'main',
    [string]$WranglerVersion = '4.171.0'
)

$ErrorActionPreference = 'Stop'
foreach ($name in 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID') {
    if (-not [Environment]::GetEnvironmentVariable($name)) { throw "Umgebungsvariable $name fehlt." }
}
$SnapshotZip = (Resolve-Path $SnapshotZip).Path
$repo = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$snapshot = Join-Path ([IO.Path]::GetTempPath()) ('wg-snapshot-{0:yyyyMMdd-HHmmss}' -f (Get-Date))

Push-Location $repo
try {
    Expand-Archive -Path $SnapshotZip -DestinationPath $snapshot -Force

    if (-not (Test-Path 'node_modules\esbuild')) {
        if (Test-Path 'package-lock.json') { npm ci } else { npm install }
        if ($LASTEXITCODE -ne 0) { throw 'npm install/ci fehlgeschlagen.' }
    }
    node scripts\build.mjs --readonly --snapshot $snapshot
    if ($LASTEXITCODE -ne 0) { throw 'Build der Nur-Lese-Ansicht fehlgeschlagen.' }

    npx --yes "wrangler@$WranglerVersion" pages deploy 'web\dist-readonly' --project-name $ProjectName --branch $Branch --commit-dirty=true
    if ($LASTEXITCODE -ne 0) { throw 'Upload zu Cloudflare Pages fehlgeschlagen.' }
    Write-Output "Veröffentlicht: Projekt $ProjectName, Zweig $Branch"
}
finally {
    Pop-Location
    if (Test-Path $snapshot) { Remove-Item $snapshot -Recurse -Force }
}
