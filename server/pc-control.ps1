# Pitikapp Rea - commandes envoyees au PC depuis le telephone.
# Actions : playpause, next, prev, stop, volup, voldown, mute, lock, sleep, restart, shutdown.
# Les touches multimedia et volume passent par Windows (keybd_event) : elles agissent sur
# l'application de musique active, quel que soit le lecteur.

param(
  [Parameter(Mandatory = $true)][string]$Action,
  [int]$Repeat = 1
)

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PitikNative {
    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    [DllImport("user32.dll")]
    public static extern bool LockWorkStation();
    [DllImport("powrprof.dll", SetLastError = true)]
    public static extern bool SetSuspendState(bool hibernate, bool forceCritical, bool disableWakeEvent);
}
"@

$VK_VOLUME_MUTE = 0xAD
$VK_VOLUME_DOWN = 0xAE
$VK_VOLUME_UP = 0xAF
$VK_MEDIA_NEXT = 0xB0
$VK_MEDIA_PREV = 0xB1
$VK_MEDIA_STOP = 0xB2
$VK_MEDIA_PLAY_PAUSE = 0xB3

function Send-Key([byte]$vk, [int]$times = 1) {
  $n = [Math]::Max(1, [Math]::Min(20, $times))
  for ($i = 0; $i -lt $n; $i++) {
    [PitikNative]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 30
    [PitikNative]::keybd_event($vk, 0, 2, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 70
  }
}

switch ($Action.ToLowerInvariant()) {
  'playpause' { Send-Key $VK_MEDIA_PLAY_PAUSE 1 }
  'next' { Send-Key $VK_MEDIA_NEXT 1 }
  'prev' { Send-Key $VK_MEDIA_PREV 1 }
  'stop' { Send-Key $VK_MEDIA_STOP 1 }
  'volup' { Send-Key $VK_VOLUME_UP $Repeat }
  'voldown' { Send-Key $VK_VOLUME_DOWN $Repeat }
  'mute' { Send-Key $VK_VOLUME_MUTE 1 }
  'lock' { [void][PitikNative]::LockWorkStation() }
  'sleep' {
    # Veille (et non hibernation) : ne marche que si le PC accepte les deux.
    [void][PitikNative]::SetSuspendState($false, $false, $false)
  }
  'restart' {
    Start-Process -FilePath 'shutdown.exe' -ArgumentList '/r', '/t', '0' -WindowStyle Hidden
  }
  'shutdown' {
    Start-Process -FilePath 'shutdown.exe' -ArgumentList '/s', '/t', '0' -WindowStyle Hidden
  }
  'none' { }
  default {
    [Console]::Error.WriteLine("Action inconnue : $Action")
    exit 2
  }
}
