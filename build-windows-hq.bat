@echo off
chcp 65001 >nul
title TaminNet v1.6 - Build Provincial HQ Edition (Setup + Portable)
echo ========================================================
echo   Building TaminNet v1.6 - PROVINCIAL HQ EDITION (Locked)
echo   Output: TaminNet-HQ-Setup-1.6.0.exe
echo           TaminNet-HQ-Portable-1.6.0.exe
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js 20 LTS is required to build the EXE file.
    pause
    exit /b 1
)

echo [1/3] Checking dependencies...
node -e "const fs=require('fs'),p=require('./package.json');const deps=Object.keys({...p.dependencies,...p.devDependencies});process.exit(deps.every(d=>fs.existsSync('node_modules/'+d))?0:1)"
if %errorlevel% neq 0 (
    call npm install --prefer-offline --legacy-peer-deps
    if %errorlevel% neq 0 goto :fail
)

echo [2/3] Checking Electron and Electron Builder...
if not exist "node_modules\electron" (
    call npm install -D electron electron-builder --prefer-offline --legacy-peer-deps
    if %errorlevel% neq 0 goto :fail
)

echo [3/4] Packaging locked PROVINCIAL HQ edition...
call node scripts/build-edition.mjs hq
if %errorlevel% neq 0 goto :fail

echo [4/4] Building standalone Server 16 sync agent (TaminNet-Sync.exe)...
call build-windows-sync.bat --no-pause

echo.
echo ========================================================
echo   SUCCESS! Provincial HQ Edition EXE files + TaminNet-Sync.exe are ready in:
echo   %cd%\release\
echo ========================================================
explorer "%cd%\release"
pause
exit /b 0

:fail
echo.
echo [ERROR] Build failed. Check the message above.
pause
exit /b 1
