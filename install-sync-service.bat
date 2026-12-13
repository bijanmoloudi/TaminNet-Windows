@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
title TaminNet v1.6 - Server 16 Scheduled Sync Installer (TaminNet-Sync.exe)
echo ========================================================================
echo   TaminNet v1.6 - Silent FTP Sync Scheduler for Server 16
echo   Uses standalone TaminNet-Sync.exe (~30 KB) - Zero Desktop EXE on Server
echo ========================================================================
echo.
echo Place TaminNet-Sync.exe and this file inside your shared data folder on
echo Server 16 (next to taminnet.db and sync-agent-config.json) and run once.
echo You will NEVER need to update TaminNet-Sync.exe when upgrading Desktop!
echo.

REM Auto-detect TaminNet-Sync.exe in the current folder
set "SYNC_EXE="
if exist "%cd%\TaminNet-Sync.exe" (
    set "SYNC_EXE=%cd%\TaminNet-Sync.exe"
) else if exist "%~dp0TaminNet-Sync.exe" (
    set "SYNC_EXE=%~dp0TaminNet-Sync.exe"
)

if not "!SYNC_EXE!"=="" (
    echo Detected sync agent:
    echo   !SYNC_EXE!
    echo.
    set /p "INPUT_EXE=Press Enter to use detected TaminNet-Sync.exe, or paste another path: "
    if not "!INPUT_EXE!"=="" set "SYNC_EXE=!INPUT_EXE!"
) else (
    set /p "SYNC_EXE=Paste full path to TaminNet-Sync.exe (e.g. D:\IT\TaminNet-Data\TaminNet-Sync.exe): "
)

set "SYNC_EXE=!SYNC_EXE:"=!"
if "!SYNC_EXE!"=="" (
    echo [ERROR] Executable path cannot be empty.
    pause
    exit /b 1
)
if not exist "!SYNC_EXE!" (
    echo [ERROR] File not found: !SYNC_EXE!
    pause
    exit /b 1
)

echo.
echo Select sync mode:
echo   1 - BRANCH mode (Upload Branch-XXXX.json from sync-outbox to Provincial FTP)
echo   2 - HQ mode     (Download subordinate branches from Provincial FTP into sync-inbox)
set /p "MODE_CHOICE=Enter 1 or 2: "

if "!MODE_CHOICE!"=="1" (
    set "WORKER_MODE=branch"
    set "TASK_NAME=TaminNet-Sync-Branch"
    set "DEFAULT_TIME=22:00"
) else if "!MODE_CHOICE!"=="2" (
    set "WORKER_MODE=hq"
    set "TASK_NAME=TaminNet-Sync-HQ"
    set "DEFAULT_TIME=22:30"
) else (
    echo [ERROR] Invalid choice. Please enter 1 or 2.
    pause
    exit /b 1
)

echo.
set "DETECTED_DATA="
if exist "%cd%\taminnet.db" set "DETECTED_DATA=%cd%"
if "!DETECTED_DATA!"=="" if exist "%cd%\sync-agent-config.json" set "DETECTED_DATA=%cd%"

if not "!DETECTED_DATA!"=="" (
    echo Detected data folder:
    echo   !DETECTED_DATA!
    set /p "DATA_DIR=Press Enter to use detected folder, or paste local path to data folder: "
    if "!DATA_DIR!"=="" set "DATA_DIR=!DETECTED_DATA!"
) else (
    set /p "DATA_DIR=Enter local folder on Server 16 containing taminnet.db (e.g. D:\IT\TaminNet-Data): "
)

set "DATA_DIR=!DATA_DIR:"=!"
if "!DATA_DIR!"=="" (
    echo [ERROR] Data folder path cannot be empty.
    pause
    exit /b 1
)

echo.
echo Select schedule type:
echo   1 - Daily at a fixed time (Recommended - e.g. !DEFAULT_TIME! every night)
echo   2 - Repeat every N minutes (e.g. every 60 minutes)
set /p "SCHED_CHOICE=Enter 1 or 2 (default 1): "
if "!SCHED_CHOICE!"=="" set "SCHED_CHOICE=1"

set "LOG_FILE=!DATA_DIR!\sync-!WORKER_MODE!.log"
set "TASK_CMD=\"!SYNC_EXE!\" --mode=!WORKER_MODE! --data-dir=\"!DATA_DIR!\" --log-file=\"!LOG_FILE!\""

if "!SCHED_CHOICE!"=="2" (
    echo.
    set /p "INTERVAL_MIN=Enter sync interval in minutes (default 60): "
    if "!INTERVAL_MIN!"=="" set "INTERVAL_MIN=60"
    set "SCHED_DESC=Every !INTERVAL_MIN! minutes"
    echo.
    echo [INFO] Creating Scheduled Task "!TASK_NAME!" (Every !INTERVAL_MIN! minutes)...
    schtasks /Create /F /SC MINUTE /MO !INTERVAL_MIN! /TN "!TASK_NAME!" /TR "!TASK_CMD!" /RU SYSTEM /RL HIGHEST
    if !errorlevel! neq 0 (
        echo [WARN] Retrying with current Windows user...
        schtasks /Create /F /SC MINUTE /MO !INTERVAL_MIN! /TN "!TASK_NAME!" /TR "!TASK_CMD!"
        if !errorlevel! neq 0 goto :fail
    )
) else (
    echo.
    set /p "RUN_TIME=Enter daily run time in 24-hour HH:MM format (default !DEFAULT_TIME!): "
    if "!RUN_TIME!"=="" set "RUN_TIME=!DEFAULT_TIME!"
    set "SCHED_DESC=Daily at !RUN_TIME!"
    echo.
    echo [INFO] Creating Daily Scheduled Task "!TASK_NAME!" at !RUN_TIME!...
    schtasks /Create /F /SC DAILY /ST !RUN_TIME! /TN "!TASK_NAME!" /TR "!TASK_CMD!" /RU SYSTEM /RL HIGHEST
    if !errorlevel! neq 0 (
        echo [WARN] Retrying with current Windows user...
        schtasks /Create /F /SC DAILY /ST !RUN_TIME! /TN "!TASK_NAME!" /TR "!TASK_CMD!"
        if !errorlevel! neq 0 goto :fail
    )
)

echo.
echo ========================================================================
echo   SUCCESS! Silent Scheduled Task "!TASK_NAME!" is active on Server 16.
echo   Sync Agent    : !SYNC_EXE!
echo   Data folder   : !DATA_DIR!
echo   Log file      : !LOG_FILE!
echo   Schedule      : !SCHED_DESC!
echo.
echo   Test now      : schtasks /Run /TN "!TASK_NAME!"
echo   Remove task   : schtasks /Delete /TN "!TASK_NAME!" /F
echo ========================================================================
pause
exit /b 0

:fail
echo [ERROR] Failed to create Scheduled Task. Right-click this file and choose "Run as Administrator".
pause
exit /b 1
