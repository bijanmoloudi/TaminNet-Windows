@echo off
chcp 65001 >nul
title TaminNet Desktop - Build Windows EXE Installer
echo ========================================================
echo   Building TaminNet Windows Installer (.exe) & Portable
echo ========================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js 20 LTS is required to build the .exe file.
    echo Download from: https://nodejs.org
    pause
    exit /b 1
)

echo [1/4] Installing project dependencies...
call npm install
if %errorlevel% neq 0 goto :fail

echo [2/4] Installing Electron and Electron Builder...
call npm install -D electron electron-builder
if %errorlevel% neq 0 goto :fail

echo [3/4] Building frontend and embedded SQLite server...
call npm run build
if %errorlevel% neq 0 goto :fail
call npm run build:server
if %errorlevel% neq 0 goto :fail

echo [4/4] Packaging Windows Installer (.exe) and Portable (.exe)...
call npx electron-builder --win --config electron-builder.json
if %errorlevel% neq 0 goto :fail

echo.
echo ========================================================
echo   SUCCESS! Your Windows .exe files are ready in:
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
