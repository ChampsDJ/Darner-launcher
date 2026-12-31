# Regenerates ..\src\catalog.json from Darner's own F1 code (run after Darner is updated).
# It puts catalog_dump.rs into darner-pc for one test run and then restores the three files it touched with git.
# It also takes over TrueKeys' default settings file, which the launcher carries.
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$f1 = Join-Path $repo 'native\crates\darner-pc\src\panels\f1'
$out = (Join-Path $PSScriptRoot '..\src\catalog.json')
$touched = @('native/crates/darner-pc/src/panels/f1/look.rs', 'native/crates/darner-pc/src/panels/f1/mod.rs', 'native/crates/darner-pc/src/panels/f1/base/ours.rs')

$dirty = git -C $repo status --porcelain -- $touched
if ($dirty) { throw "These files have changes of their own; commit or stash them first:`n$dirty" }

try {
    Copy-Item (Join-Path $PSScriptRoot 'catalog_dump.rs') (Join-Path $f1 'catalog_dump.rs')
    Add-Content -Encoding utf8 (Join-Path $f1 'look.rs') "`n#[cfg(test)]`npub(super) const LAYOUT_FOR_DUMP: &[(&str, &[(&str, &[&str])])] = LAYOUT;"
    Add-Content -Encoding utf8 (Join-Path $f1 'base\ours.rs') "`n#[cfg(test)]`npub(crate) fn choice_for_dump(row: &str, value: &str, of: &Setting) -> Option<Option<usize>> {`n    choice(row, value, of)`n}"
    $mod = Join-Path $f1 'mod.rs'
    $text = [IO.File]::ReadAllText($mod)
    if ($text -notmatch "(?m)^mod tests;\r?$") { throw 'mod.rs no longer has "mod tests;"' }
    $text = [regex]::Replace($text, "(?m)^mod tests;(\r?)$", "mod tests;`$1`n#[cfg(test)]`$1`nmod catalog_dump;`$1", 1)
    [IO.File]::WriteAllText($mod, $text)

    $env:CATALOG_OUT = [IO.Path]::GetFullPath($out)
    if (-not $env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR = Join-Path $repo 'target\native' }
    Push-Location (Join-Path $repo 'native')
    try {
        cmd /c "cargo test --locked -p darner-pc --lib dump_catalog -- --nocapture 2>&1"
        if ($LASTEXITCODE -ne 0) { throw "cargo test failed ($LASTEXITCODE)" }
    } finally { Pop-Location }
    Write-Host "catalog written: $env:CATALOG_OUT"
    Copy-Item -Force (Join-Path $repo 'native\truekeys\config\truekeys.ini') (Join-Path $PSScriptRoot '..\src-tauri\truekeys.ini')
} finally {
    Remove-Item -ErrorAction SilentlyContinue (Join-Path $f1 'catalog_dump.rs')
    git -C $repo checkout -- $touched
}
