@echo off
title Pitikapp Rea - Serveur (temperatures)
fltmc >nul 2>&1
if not errorlevel 1 goto run
echo Demande des droits administrateur pour lire la temperature du processeur...
powershell -NoProfile -Command "try { Start-Process -FilePath '%~sf0' -Verb RunAs -ErrorAction Stop } catch { exit 1 }"
if not errorlevel 1 exit /b 0
echo Droits administrateur refuses : demarrage sans la temperature du processeur.
timeout /t 2 >nul
:run
call "%~dp0start-server.bat"
