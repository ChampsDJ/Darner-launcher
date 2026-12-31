# Updates Darner the way it was first set up: the newest official release's source from git.gtahub.st is built on this PC, with the
# prepared shader list taken from that release's official darner.exe (checked against the SHA-256 its release notes publish). The new
# darner.exe replaces the kit's; the one it replaces is kept in <kit>\versions\ for the launcher's Roll back.
#
#   update-darner.ps1 -Kit D:\Games\Darner-play [-Tag v2026.12.30.01] [-Force] [-NoPause]
#
# The launcher runs this in a console window of its own. It writes <kit>\update-status.json at the end and holds <kit>\update.lock
# while it works.
param(
    [Parameter(Mandatory = $true)][string]$Kit,
    [string]$Tag = '',
    [switch]$Force,
    [switch]$NoPause
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$Kit = (Resolve-Path $Kit).Path
$Api = 'https://git.gtahub.st/api/v1/repos/TrustNo1/Darner'
$Remote = 'https://git.gtahub.st/TrustNo1/Darner.git'
# Microsoft's Agility SDK runtime the build carries (1.620.2, the version Darner asks for), and its license.
$D3D12Sha = '70a6d47d335b4a15180544c01a35b84474522a369dc582d85fe057313a3aeaa0'
$D3D12LicenseSha = 'c30b054818f141f016901bbb6260069bed3bdb0ee30bbad52f389258ec1a50af'
# Where they come from when target\d3d12-input is not there yet (a new PC): Microsoft's NuGet package, checked by its SHA-256.
$D3D12Package = 'https://api.nuget.org/v3-flatcontainer/microsoft.direct3d.d3d12/1.620.2/microsoft.direct3d.d3d12.1.620.2.nupkg'
$D3D12PackageSha = '70489669c2bbeaf318b62d72b0ac3e753d521387bfc848c9763791c4e920bfcc'
$Steps = 9
$Log = Join-Path $Kit 'logs\update-darner.log'
New-Item -ItemType Directory -Force (Split-Path $Log) | Out-Null

# The log stays open for the whole run and others may read it meanwhile: the launcher shows it live. A line that cannot be written is
# never a reason for the update to fail.
$script:LogWriter = $null
try {
    $stream = New-Object IO.FileStream($Log, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::ReadWrite)
    $script:LogWriter = New-Object IO.StreamWriter($stream, (New-Object Text.UTF8Encoding($false)))
    $script:LogWriter.AutoFlush = $true
} catch { Write-Host "(the log $Log cannot be written: $_)" }
function LogLine([string]$text) { if ($script:LogWriter) { try { $script:LogWriter.WriteLine($text) } catch {} } }
function Say([string]$text) { Write-Host $text; LogLine "$(Get-Date -Format s) $text" }
function Step([int]$n, [string]$text) { Write-Host ''; Say "[$n/$Steps] $text" }
function Status([string]$state, [string]$message, [string]$tag) {
    $o = [ordered]@{ state = $state; message = $message; tag = $tag; at = (Get-Date -Format s) }
    [IO.File]::WriteAllText((Join-Path $Kit 'update-status.json'), ($o | ConvertTo-Json))
}
function Sha256([string]$path) { (Get-FileHash -Algorithm SHA256 $path).Hash.ToLowerInvariant() }
function Run([string]$what, [string]$dir, [string]$line, [hashtable]$vars = @{}) {
    # (The variables are set here, not in the line: cmd would cut a folder's name at an &. An empty one is taken away.)
    $before = @{}
    foreach ($k in $vars.Keys) { $before[$k] = [Environment]::GetEnvironmentVariable($k); [Environment]::SetEnvironmentVariable($k, $vars[$k]) }
    # (cmd's own redirection: PowerShell 5.1 would turn every line on stderr into an error.)
    Push-Location $dir
    try {
        cmd /c "$line 2>&1" | ForEach-Object { Write-Host $_; LogLine "$_" }
        if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE). The whole log: $Log" }
    } finally {
        Pop-Location
        foreach ($k in $before.Keys) { [Environment]::SetEnvironmentVariable($k, $before[$k]) }
    }
}
function GameRunning {
    $mine = @((Join-Path $Kit 'darner.exe'), (Join-Path $Kit 'native\darner.exe')) | ForEach-Object { $_.ToLowerInvariant() }
    @(Get-Process -Name darner -ErrorAction SilentlyContinue | Where-Object { $_.Path -and ($mine -contains $_.Path.ToLowerInvariant()) }).Count -gt 0
}

$lock = $null
$installed = $false
$tagShown = $Tag
try {
    try { $lock = [IO.File]::Open((Join-Path $Kit 'update.lock'), 'Create', 'ReadWrite', 'None') }
    catch { throw 'Another update is running already.' }
    Remove-Item -ErrorAction SilentlyContinue (Join-Path $Kit 'update-status.json')
    Say "=== Darner update (build from source) ==="
    Say "Source: $Repo"
    Say "Kit:    $Kit"
    foreach ($tool in 'git', 'cargo') {
        if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool is not installed (or not on PATH). The update builds Darner from source and needs Git and Rust (rustup, with Visual Studio's C++ build tools)." }
    }

    Step 1 'Which release is the newest'
    $headers = @{ 'User-Agent' = 'darner-launcher' }
    if ($Tag) { $rel = Invoke-RestMethod -Headers $headers "$Api/releases/tags/$Tag" }
    else { $rel = Invoke-RestMethod -Headers $headers "$Api/releases/latest" }
    $Tag = $rel.tag_name
    $tagShown = $Tag
    if ($Tag -notmatch '^v\d{4}\.\d{2}\.\d{2}\.\d{2}$') { throw "Unexpected release name '$Tag'." }
    Say "Release: $Tag (published $($rel.published_at))"
    $record = $null
    $recordFile = Join-Path $Kit 'darner-version.json'
    if (Test-Path $recordFile) { $record = Get-Content -Raw $recordFile | ConvertFrom-Json }
    if ($record -and $record.tag -eq $Tag -and -not $Force) {
        Say "darner.exe is $Tag already. Nothing to do (use -Force to build it again)."
        Status 'current' "Darner $Tag is installed already." $Tag
        return
    }
    $asset = @($rel.assets | Where-Object { $_.name -eq 'darner.exe' })
    if ($asset.Count -ne 1) { throw "The release has no single darner.exe to take the shader list from." }
    if ($rel.body -notmatch 'sha256 of darner\.exe:\s*([0-9a-fA-F]{64})') { throw "The release notes publish no SHA-256 for darner.exe." }
    $officialSha = $Matches[1].ToLowerInvariant()

    Step 2 'Source of the release'
    # (The launcher's own folder may have changes: step 8 writes its settings list anew, and no release has that folder.)
    $dirty = git -C $Repo status --porcelain --untracked-files=no -- . ':(exclude)launcher'
    if ($dirty) { throw "The source folder has changes of its own; nothing was changed:`n$dirty" }
    Run 'git fetch' $Repo "git fetch --no-tags `"$Remote`" refs/tags/${Tag}:refs/tags/$Tag"
    $commit = (git -C $Repo rev-parse "$Tag^{commit}").Trim()
    $before = (git -C $Repo rev-parse --abbrev-ref HEAD).Trim()
    if (git -C $Repo ls-files -- launcher/tools/update-darner.ps1) {
        # The launcher is part of this repository (a fork). Checking out the release would take its folder away, so the release is merged
        # into the branch instead. Where both changed the same lines, which can only be the fork's own files below, the fork's stay.
        if ($before -eq 'HEAD') { throw 'The source folder is on no branch. Check out your main branch first (git checkout main).' }
        $was = (git -C $Repo rev-parse HEAD).Trim()
        try { Run 'git merge' $Repo "git merge --no-edit -X ours $Tag" }
        catch {
            cmd /c "git -C `"$Repo`" merge --abort 2>nul"
            throw "$Tag could not be merged into $before; the source is as it was. $_"
        }
        # What is built must be the release's own source, to the letter.
        $other = git -C $Repo diff --name-only $Tag HEAD -- . ':(exclude)launcher' ':(exclude)README.md' ':(exclude)MAP.md'
        if ($other) {
            Run 'git reset' $Repo "git reset --keep $was"
            throw "The source on $before is not that of $Tag, so nothing was built. It differs in:`n$(($other | Select-Object -First 20) -join "`n")"
        }
        Say "Merged $Tag ($commit) into $before. Push it when you like: git push"
    } else {
        Run 'git checkout' $Repo "git checkout -B release-$Tag $Tag"
        Say "Checked out $Tag ($commit) as branch release-$Tag (was on $before)."
    }

    Step 3 "The official darner.exe of $Tag (for its shader list)"
    $off = Join-Path $Repo "target\official-$Tag"
    New-Item -ItemType Directory -Force $off | Out-Null
    $offExe = Join-Path $off 'darner.exe'
    if (-not (Test-Path $offExe) -or (Sha256 $offExe) -ne $officialSha) {
        Invoke-WebRequest -UseBasicParsing -Headers $headers -Uri $asset[0].browser_download_url -OutFile "$offExe.part"
        Move-Item -Force "$offExe.part" $offExe
    }
    $got = Sha256 $offExe
    if ((Get-Item $offExe).Length -ne $asset[0].size) { throw "The download has $((Get-Item $offExe).Length) bytes, the release says $($asset[0].size)." }
    if ($got -ne $officialSha) { throw "SHA-256 of the download is $got; the release notes say $officialSha. Nothing was installed." }
    Say "SHA-256 matches the release notes: $got"

    Step 4 'Its prepared shader list'
    $tool = Join-Path $Repo 'launcher\tools\extract-list'
    $toolTarget = Join-Path $Repo 'target\tools'
    Run 'building the list tool' $tool 'cargo build --release --locked' @{ CARGO_TARGET_DIR = $toolTarget }
    $list = Join-Path $off 'render.pipelines'
    $out = & (Join-Path $toolTarget 'release\extract-list.exe') $offExe $list 2>&1
    $out | ForEach-Object { Say "$_" }
    if ($LASTEXITCODE -ne 0) { throw 'The shader list could not be taken out of the official darner.exe.' }
    if (($out -join "`n") -notmatch 'blake3 ([0-9a-f]{64}) \(carried \1\)') { throw 'The shader list was not verified.' }
    $listHash = $Matches[1]

    Step 5 'Direct3D 12 runtime the build carries'
    $agility = Get-Content -Raw (Join-Path $Repo 'apps\darner\src\agility.rs')
    if ($agility -notmatch 'D3D12SDKVersion: AtomicU32 = AtomicU32::new\(620\)') {
        throw "This release asks for another Agility SDK version than 1.620; target\d3d12-input has to be renewed by hand first."
    }
    $d3d = Join-Path $Repo 'target\d3d12-input'
    if (-not (Test-Path (Join-Path $d3d 'D3D12Core.dll')) -or -not (Test-Path (Join-Path $d3d 'microsoft-d3d12-license.txt'))) {
        Say 'Not here yet: fetching Microsoft.Direct3D.D3D12 1.620.2 from nuget.org.'
        $pkgDir = Join-Path $Repo 'target\d3d12-package'
        New-Item -ItemType Directory -Force $pkgDir, $d3d | Out-Null
        $pkg = Join-Path $pkgDir 'microsoft.direct3d.d3d12.1.620.2.nupkg'
        Invoke-WebRequest -UseBasicParsing -Uri $D3D12Package -OutFile $pkg
        if ((Sha256 $pkg) -ne $D3D12PackageSha) { throw "The NuGet package's SHA-256 is $(Sha256 $pkg), not $D3D12PackageSha." }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($pkg)
        try {
            foreach ($pair in @(@('build/native/bin/x64/D3D12Core.dll', 'D3D12Core.dll'), @('LICENSE.txt', 'microsoft-d3d12-license.txt'))) {
                $entry = $zip.Entries | Where-Object { $_.FullName -eq $pair[0] }
                if (-not $entry) { throw "The NuGet package has no $($pair[0])." }
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $d3d $pair[1]), $true)
            }
        } finally { $zip.Dispose() }
    }
    if ((Sha256 (Join-Path $d3d 'D3D12Core.dll')) -ne $D3D12Sha) { throw "target\d3d12-input\D3D12Core.dll is not the expected 1.620.2 file." }
    if ((Sha256 (Join-Path $d3d 'microsoft-d3d12-license.txt')) -ne $D3D12LicenseSha) { throw "target\d3d12-input\microsoft-d3d12-license.txt is not the expected file." }
    Say 'D3D12Core.dll 1.620.2 and its license: as expected.'

    Step 6 "Building the game's native program (several minutes)"
    $nativeTarget = Join-Path $Repo 'target\native'
    Run 'building native' (Join-Path $Repo 'native') 'cargo build --release --locked' @{ CARGO_TARGET_DIR = $nativeTarget }

    Step 7 'Building darner.exe'
    $nativeOut = Join-Path $nativeTarget 'release'
    Run 'building darner' $Repo 'cargo build --release --locked -p darner' @{
        CARGO_TARGET_DIR = ''; DARNER_BUILD = ''; DARNER_COMMIT = $commit.Substring(0, 12)
        DARNER_NATIVE_DIR = $nativeOut; DARNER_D3D12_DIR = $d3d; DARNER_NATIVE_LIST = $list
    }
    $newExe = Join-Path $Repo 'target\release\darner.exe'
    $bytes = [IO.File]::ReadAllBytes($newExe)
    $text = [Text.Encoding]::GetEncoding(28591).GetString($bytes)
    if (-not $text.Contains($listHash)) { throw 'The new darner.exe does not carry the shader list.' }
    $newSha = Sha256 $newExe
    Say "Built: $newExe ($newSha), carries the shader list $listHash."

    Step 8 "The launcher's list of Darner's settings"
    try {
        # A launcher source of its own (not one that is part of a fork) is brought to its newest release first.
        $own = Join-Path $Repo 'launcher'
        if (Test-Path (Join-Path $own '.git')) {
            cmd /c "git -C `"$own`" checkout --quiet -- src/catalog.json src-tauri/truekeys.ini 2>&1" | ForEach-Object { LogLine "$_" }
            cmd /c "git -C `"$own`" fetch --quiet --tags origin 2>&1" | ForEach-Object { LogLine "$_" }
            $newest = @(git -C $own tag --list 'v[0-9]*' --sort=-v:refname)[0]
            if ($newest) {
                git -C $own merge-base --is-ancestor $newest HEAD
                if ($LASTEXITCODE -ne 0) {
                    cmd /c "git -C `"$own`" checkout --quiet $newest 2>&1" | ForEach-Object { LogLine "$_" }
                    Say "The launcher's source: $(git -C $own describe --tags --always)"
                }
            }
        }
        & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Repo 'launcher\catalog-gen\regen.ps1') 2>&1 | ForEach-Object { LogLine "$_" }
        if ($LASTEXITCODE -ne 0) { throw "exit code $LASTEXITCODE" }
        Run 'building the launcher' (Join-Path $Repo 'launcher\src-tauri') 'cargo build --release --locked' @{ CARGO_TARGET_DIR = (Join-Path $Repo 'target\launcher') }
        $launcherNew = Join-Path $Repo 'target\launcher\release\darner-launcher.exe'
        Say 'Settings list and launcher rebuilt.'
        # The one in the kit may have updated itself since: an older one never takes its place.
        $has = Join-Path $Kit 'darner-launcher.exe'
        if ((Test-Path $has) -and [version](Get-Item $has).VersionInfo.FileVersion -gt [version](Get-Item $launcherNew).VersionInfo.FileVersion) {
            Say "The launcher in place ($((Get-Item $has).VersionInfo.FileVersion)) is newer than the one built here, so it stays."
            $launcherNew = $null
        }
    } catch {
        $launcherNew = $null
        Say "WARNING: the settings list could not be made again ($_). The launcher keeps the list it has; new settings of $Tag may be missing from it until this is fixed."
    }

    Step 9 'Putting it in place'
    while (GameRunning) {
        Say 'The game is running. Close it to finish the update (checking again in 10 s)...'
        Start-Sleep 10
    }
    $versions = Join-Path $Kit 'versions'
    $current = Join-Path $Kit 'darner.exe'
    if (Test-Path $current) {
        $name = if ($record) { "$($record.tag)_$("$($record.commit)".Substring(0, [Math]::Min(8, "$($record.commit)".Length)))" } else { 'previous_' + (Get-Date -Format yyyyMMdd-HHmmss) }
        $keep = Join-Path $versions $name
        if (-not (Test-Path (Join-Path $keep 'darner.exe'))) {
            New-Item -ItemType Directory -Force $keep | Out-Null
            Copy-Item $current (Join-Path $keep 'darner.exe')
            if (Test-Path $recordFile) { Copy-Item $recordFile (Join-Path $keep 'darner-version.json') }
        }
        Say "The darner.exe it replaces is kept in $keep"
    }
    Copy-Item -Force $newExe "$current.new"
    Move-Item -Force "$current.new" $current
    $installed = $true
    $rec = [ordered]@{
        tag = $Tag; commit = $commit; built = 'local'; sha256 = $newSha; shaderListBlake3 = $listHash
        officialSha256 = $officialSha; installedAt = (Get-Date -Format s)
    }
    [IO.File]::WriteAllText($recordFile, ($rec | ConvertTo-Json))
    if ($launcherNew -and (Test-Path $launcherNew)) {
        $lexe = Join-Path $Kit 'darner-launcher.exe'
        try {
            Copy-Item -Force $launcherNew "$lexe.new"
            if (Test-Path $lexe) {
                # A running program can be renamed, not written over. After two updates in one sitting the .old one is the one that runs.
                $aside = "$lexe.old"
                if (Test-Path $aside) { try { Remove-Item -Force $aside } catch { $aside = "$lexe.old-$(Get-Date -Format yyyyMMddHHmmss)" } }
                Move-Item $lexe $aside
            }
            Move-Item "$lexe.new" $lexe
            Say 'The new launcher is in place; it is used from its next start.'
        } catch { Say "WARNING: the new launcher could not be put in place ($_). It is at $launcherNew." }
    }
    # The start scripts go with the launcher. One that differs is kept beside the new one as .old.
    foreach ($script in 'bin\launch.cmd', 'Play Darner.cmd') {
        $from = Join-Path $Repo "launcher\kit\$script"; $to = Join-Path $Kit $script
        try {
            if (-not (Test-Path $from) -or ((Test-Path $to) -and (Sha256 $from) -eq (Sha256 $to))) { continue }
            New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null
            if (Test-Path $to) { Copy-Item -Force $to "$to.old" }
            Copy-Item -Force $from $to
            Say "$script is the new one."
        } catch { Say "WARNING: $script could not be renewed ($_)." }
    }
    Say ''
    Say "Done: darner.exe is $Tag, built here from $commit. The first start prepares the shaders again."
    Status 'done' "Darner $Tag is installed (built here from $($commit.Substring(0, 8)))." $Tag
} catch {
    Say ''
    Say "UPDATE FAILED: $_"
    if ($installed) { Say 'The new darner.exe is in place all the same.' } else { Say 'darner.exe was not changed.' }
    # (A second update that finds the first one running leaves the first one's word alone.)
    if ($lock) { Status 'failed' "$_" $tagShown }
} finally {
    if ($lock) { $lock.Close(); Remove-Item -ErrorAction SilentlyContinue (Join-Path $Kit 'update.lock') }
    if ($script:LogWriter) { $script:LogWriter.Dispose() }
    Write-Host ''
    if (-not $NoPause) { Read-Host 'Press Enter to close this window' }
}
