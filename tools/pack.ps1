# Packs a built launcher and its start scripts into the ZIP of a release, and prints the SHA-256 of both.
#
#   pack.ps1 -Exe <darner-launcher.exe> [-Out <folder>]
param([Parameter(Mandatory = $true)][string]$Exe, [string]$Out = 'dist')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..").Path
if ((Get-Content -Raw "$root\src-tauri\tauri.conf.json") -notmatch '"version":\s*"([\d.]+)"') { throw 'tauri.conf.json names no version.' }
New-Item -ItemType Directory -Force $Out | Out-Null
# (1.0.0 is written 1.0; the third number is for fixes. The release's tag is the same: v1.0.)
$version = $Matches[1] -replace '^(\d+\.\d+)\.0$', '$1'
$zipFile = Join-Path (Resolve-Path $Out).Path "darner-launcher-$version.zip"
if (Test-Path $zipFile) { Remove-Item $zipFile }
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::Open($zipFile, 'Create')
try {
    foreach ($pair in @(@((Resolve-Path $Exe).Path, 'darner-launcher.exe'), @("$root\kit\bin\launch.cmd", 'bin/launch.cmd'), @("$root\kit\Play Darner.cmd", 'Play Darner.cmd'), @("$root\LICENSE", 'LICENSE.txt'))) {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $pair[0], $pair[1], 'Optimal')
    }
} finally { $zip.Dispose() }
Get-FileHash -Algorithm SHA256 $zipFile, $Exe | ForEach-Object { "$(Split-Path -Leaf $_.Path) $($_.Hash.ToLowerInvariant())" }
