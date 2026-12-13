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

node -e "const fs=require('fs'),p=require('./package.json');const deps=Object.keys({...p.dependencies,...p.devDependencies});process.exit(deps.every(d=>fs.existsSync('node_modules/'+d))?0:1)"
if %errorlevel% equ 0 goto :start_app
echo Installing missing or updated packages...
call npm install --prefer-offline --legacy-peer-deps
if %errorlevel% neq 0 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
)

:start_app

echo Starting TaminNet Desktop on http://127.0.0.1:3000 ...
start "" http://127.0.0.1:3000
call npm run dev
pause
