@echo off
setlocal
title Obsession
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 or newer is required. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo Could not install dependencies.
    pause
    exit /b 1
  )
)

if not defined OBSESSION_NO_BROWSER (
  start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 4; Start-Process 'http://localhost:5173'"
)

echo.
echo   Obsession is starting at http://localhost:5173
echo   Your browser will open automatically.
echo   Keep this window open while you use the app. Press Ctrl+C to stop.
echo.
call npm run dev

if errorlevel 1 (
  echo.
  echo Obsession stopped with an error.
  pause
)
endlocal
