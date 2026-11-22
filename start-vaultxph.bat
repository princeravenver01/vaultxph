@echo off
title VaultX PH — Local Launcher
cd /d "%~dp0"

echo ==================================================
echo   VaultX PH — Starting Node.js + React App
echo ==================================================

if not exist "node_modules" (
  echo Installing root dependencies...
  call npm install
)

if not exist "client\node_modules" (
  echo Installing client dependencies...
  call npm --prefix client install
)

echo Launching Express API (port 5000) and Vite Client (port 5173)...
start "VaultX PH Server" cmd /k "npm run dev"

echo Waiting for dev server to initialize...
timeout /t 5 /nobreak >nul

echo Opening Registration, User, Admin, and Super Admin portals...
start "" "http://localhost:5173/"
start "" "http://localhost:5173/user"
start "" "http://localhost:5173/admin"
start "" "http://localhost:5173/super-admin"

echo Done! Close the "VaultX PH Server" window to stop the app.

