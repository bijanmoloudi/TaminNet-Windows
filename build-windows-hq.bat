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

echo [1/4] Checking dependencies...
node -e "const fs=require('fs'),p=require('./package.json');const deps=Object.keys({...p.dependencies,...p.devDependencies});process.exit(deps.every(d=>fs.existsSync('node_modules/'+d))?0:1)"
if %errorlevel% equ 0 goto :step2
echo     Installing missing or updated project dependencies...
call npm install --prefer-offline --legacy-peer-deps
if %errorlevel% neq 0 goto :fail

:step2
echo [2/4] Checking Electron and Electron Builder...
if exist "node_modules\electron" if exist "node_modules\electron-builder" goto :step3
echo     Installing Electron and Electron Builder...
call npm install -D --no-save electron electron-builder --prefer-offline --legacy-peer-deps
if %errorlevel% neq 0 goto :fail

:step3
echo [3/4] Packaging locked PROVINCIAL HQ edition...
call node scripts/build-edition.mjs hq
if %errorlevel% neq 0 goto :fail

:step4
echo [4/4] Building standalone Server 16 sync agent (TaminNet-Sync.exe)...
call build-windows-sync.bat --no-pause
if %errorlevel% neq 0 goto :fail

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
