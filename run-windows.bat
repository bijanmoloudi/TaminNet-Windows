@echo off
chcp 65001 >nul
title TaminNet Desktop - Windows Launcher
echo ====================================================
echo   TaminNet Desktop - Windows Launcher
echo ====================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not installed.
    echo Please install Node.js 20 LTS from https://nodejs.org and run this file again.
    pause
    exit /b 1
)

if not exist "node_modules" (
    echo Installing packages for first run...
    call npm install --legacy-peer-deps
    if %errorlevel% neq 0 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo Starting TaminNet Desktop on http://127.0.0.1:3000 ...
start "" http://127.0.0.1:3000
call npm run dev
pause
