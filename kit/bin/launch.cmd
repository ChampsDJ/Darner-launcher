@echo off
rem Starts Darner with its saves, settings, cache, logs and temporary files all kept in this kit.
rem The launcher's PLAY button and "Play Darner.cmd" both run this. The game folder is named in game-dir.txt.
setlocal
for %%I in ("%~dp0..") do set "KIT=%%~fI"
set "DARNER_HOME=%KIT%"
set "DARNER_DATA_DIR=%KIT%\data"
set "DARNER_CACHE_DIR=%KIT%\cache"
rem Darner keeps achievements, key bindings and a few other files in LOCALAPPDATA: that is a folder of the kit too.
set "LOCALAPPDATA=%KIT%\localappdata"
set "TEMP=%KIT%\temp"
set "TMP=%KIT%\temp"
if not exist "%LOCALAPPDATA%" mkdir "%LOCALAPPDATA%"
if not exist "%TEMP%" mkdir "%TEMP%"
set "DARNER_GAME_DIR=%DARNER_KIT_GAME%"
set "DARNER_KIT_GAME="
rem (The file is UTF-8: a folder with letters beyond plain English in its name needs that said.)
chcp 65001 >nul
if exist "%KIT%\game-dir.txt" for /f "usebackq delims=" %%G in ("%KIT%\game-dir.txt") do if not defined DARNER_GAME_DIR set "DARNER_GAME_DIR=%%~G"
if not exist "%DARNER_GAME_DIR%\game_scarlett_master.exe" (
    if exist "%KIT%\game-dir.txt" (echo The game was not found in "%DARNER_GAME_DIR%". Correct the folder in "%KIT%\game-dir.txt".) else echo Start darner-launcher.exe and choose the game folder there.
    pause
    exit /b 1
)
cd /d "%KIT%"
"%KIT%\darner.exe" %*
if errorlevel 1 pause
