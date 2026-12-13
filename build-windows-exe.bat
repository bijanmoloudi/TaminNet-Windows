@echo off
chcp 65001 >nul
title TaminNet Desktop - Build Windows EXE Installer
echo ========================================================
echo   Building TaminNet Windows Setup and Portable EXE
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js 20 LTS is required to build the EXE file.
    echo Download from: https://nodejs.org
    pause
    exit /b 1
)

if exist "node_modules\better-sqlite3" (
    rmdir /s /q "node_modules\better-sqlite3"
)

echo [1/4] Checking project dependencies...
node -e "const fs=require('fs'),p=require('./package.json');const deps=Object.keys({...p.dependencies,...p.devDependencies});process.exit(deps.every(d=>fs.existsSync('node_modules/'+d))?0:1)"
if %errorlevel% equ 0 goto :deps_ok
echo     Installing missing or updated project dependencies...
call npm install --prefer-offline --legacy-peer-deps
if %errorlevel% neq 0 goto :fail
goto :step2
:deps_ok
echo     All dependencies already installed, skipping download.

:step2
echo [2/4] Checking Electron and Electron Builder...
if exist "node_modules\electron" if exist "node_modules\electron-builder" goto :electron_ok
echo     Installing Electron and Electron Builder...
call npm install -D --no-save electron electron-builder --prefer-offline --legacy-peer-deps
if %errorlevel% neq 0 goto :fail
goto :step3
:electron_ok
echo     Electron already installed, skipping download.

:step3

echo [3/4] Building frontend and embedded SQLite server...
call npm run build
if %errorlevel% neq 0 goto :fail
call npm run build:server
if %errorlevel% neq 0 goto :fail

echo [4/4] Packaging Windows Setup EXE and Portable EXE...
call npx electron-builder --win --config electron-builder.json
if %errorlevel% neq 0 goto :fail

echo.
echo ========================================================
echo   SUCCESS! Your Windows EXE files are ready in:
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
