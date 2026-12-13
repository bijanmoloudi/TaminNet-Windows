@echo off
chcp 65001 >nul
setlocal
title TaminNet v1.6 - Build Standalone Server 16 Sync Agent (TaminNet-Sync.exe)

set "NO_PAUSE=0"
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"

echo ========================================================
echo   Building Standalone TaminNet-Sync.exe (~30 KB)
echo   (Pure Windows .NET 4.x - Zero extra installs on Server 16)
echo ========================================================
echo.

set "CSC="
if exist "%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" (
    set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
) else if exist "%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe" (
    set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)

if "%CSC%"=="" (
    echo [ERROR] Windows built-in .NET Framework 4.x compiler ^(csc.exe^) was not found.
    if "%NO_PAUSE%"=="0" pause
    exit /b 1
)

if not exist "release" mkdir "release"

"%CSC%" /nologo /optimize+ /target:winexe /out:"release\TaminNet-Sync.exe" /reference:System.Web.Extensions.dll "tools\TaminNetSync.cs"
if %errorlevel% neq 0 (
    echo [ERROR] Failed to compile tools\TaminNetSync.cs
    if "%NO_PAUSE%"=="0" pause
    exit /b 1
)

copy /y "install-sync-service.bat" "release\install-sync-service.bat" >nul

echo [OK] Built release\TaminNet-Sync.exe and copied release\install-sync-service.bat
if "%NO_PAUSE%"=="0" (
    echo.
    echo Copy ONLY these 2 files into the shared data folder on Server 16:
    echo   1. release\TaminNet-Sync.exe
    echo   2. release\install-sync-service.bat
    pause
)
exit /b 0
