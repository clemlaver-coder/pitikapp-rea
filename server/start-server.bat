@echo off
set "NODE_OPTIONS="
cd /d "%~dp0.."
if not exist node_modules (
  echo Installation des dependances...
  call npm install
)
rem Le serveur tourne en arriere-plan : aucune fenetre ne reste dans la barre des taches.
rem Une icone Pitikapp apparait pres de l'horloge (icones masquees).
rem Clic sur l'icone : Ouvrir le tableau de bord, Adresse du PC, Ouvrir le journal, Redemarrer le serveur, Arreter le serveur.
start "" wscript.exe "%~dp0start-hidden.vbs"
exit /b 0
