' Pitikapp Rea - demarrage sans fenetre.
' Lance tray.ps1 en arriere-plan : le serveur tourne sans fenetre dans la barre des taches
' et une icone Pitikapp apparait pres de l'horloge (zone de notification).
Option Explicit
Dim sh, fso, here, cmd
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -Sta -WindowStyle Hidden -File """ & here & "\tray.ps1"""
sh.Run cmd, 0, False
