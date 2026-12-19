@echo off
title Pitikapp Rea - Serveur
set "NODE_OPTIONS="
cd /d "%~dp0.."
if not exist node_modules (
  echo Installation des dependances...
  call npm install
)
echo.
echo ==============================================
echo   Pitikapp Rea - Serveur demarre
echo   Ne fermez pas cette fenetre pendant l'utilisation.
echo ==============================================
echo.
node server\index.js
echo.
pause
