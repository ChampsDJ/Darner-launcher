# For a throwaway machine only: takes Git, Rust and Visual Studio's C++ tools away, so the launcher has to get them, as on a new PC.
# (The Windows SDK stays. Windows would still count it as installed if its folder were moved away, and never put it back.)
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'This removes programs. It only runs on a GitHub machine.' }
$ErrorActionPreference = 'Stop'
Start-Process -Wait 'C:\Program Files\Git\unins000.exe' '/VERYSILENT /NORESTART /SUPPRESSMSGBOXES'
cmd /c 'rustup self uninstall -y 2>&1' | Out-Host
Get-Process | Where-Object { $_.Path -like '*Microsoft Visual Studio*' } | Stop-Process -Force
$date = 'hidden'
Rename-Item 'C:\Program Files\Microsoft Visual Studio' "Microsoft Visual Studio.$date"
Rename-Item 'C:\Program Files (x86)\Microsoft Visual Studio' "Microsoft Visual Studio.$date"
Rename-Item 'C:\ProgramData\Microsoft\VisualStudio\Packages\_Instances' "_Instances.$date"
foreach ($p in 'C:\Program Files\Git\cmd\git.exe', "$env:USERPROFILE\.cargo\bin\cargo.exe", 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe') {
    "$p there: $(Test-Path $p)"
}
"winget: $(Get-Item "$env:LOCALAPPDATA\Microsoft\WindowsApps\winget.exe" -Force -ErrorAction SilentlyContinue)"
Get-PSDrive C, D -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Name): $([int]($_.Free / 1GB)) GB free" }
