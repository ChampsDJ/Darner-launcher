# Builds darner-launcher.exe for others to use: without the paths of the PC it is built on, which a Rust program otherwise carries
# in its error messages. The result is checked, and its place and SHA-256 are printed.
#
#   build.ps1 [-Target <folder for the build's files>]
param([string]$Target = '')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..").Path
if (-not $Target) { $Target = Join-Path $root 'src-tauri\target' }
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
$rustupHome = if ($env:RUSTUP_HOME) { $env:RUSTUP_HOME } else { Join-Path $env:USERPROFILE '.rustup' }
# (The last one that fits is the one used, so the narrower ones come later.)
$map = @("$env:USERPROFILE=home", "$Target=target", "$root=launcher", "$rustupHome=rustup", "$cargoHome=cargo")
$old = $env:CARGO_ENCODED_RUSTFLAGS, $env:CARGO_TARGET_DIR
Push-Location (Join-Path $root 'src-tauri')
try {
    $env:CARGO_ENCODED_RUSTFLAGS = ($map | ForEach-Object { "--remap-path-prefix=$_" }) -join [char]0x1f
    $env:CARGO_TARGET_DIR = $Target
    cmd /c "cargo build --release --locked 2>&1"
    if ($LASTEXITCODE -ne 0) { throw "cargo build failed ($LASTEXITCODE)" }
} finally {
    Pop-Location
    $env:CARGO_ENCODED_RUSTFLAGS, $env:CARGO_TARGET_DIR = $old
}
$exe = Join-Path $Target 'release\darner-launcher.exe'
$bytes = [IO.File]::ReadAllBytes($exe)
foreach ($text in [Text.Encoding]::GetEncoding(28591).GetString($bytes), [Text.Encoding]::Unicode.GetString($bytes)) {
    foreach ($word in ($env:USERPROFILE, $env:USERPROFILE.Replace('\', '/'), $root, $cargoHome) | Select-Object -Unique) {
        if ($text.IndexOf($word, [StringComparison]::OrdinalIgnoreCase) -ge 0) { throw "$exe still holds `"$word`"." }
    }
}
Write-Host "$exe"
Write-Host "SHA-256 $((Get-FileHash -Algorithm SHA256 $exe).Hash.ToLowerInvariant())"
