# Pitikapp Rea - musique en cours sur le PC (lecture seule).
# Ecrit une ligne JSON a chaque tour (1 s en lecture, 2 s sinon) :
# titre, artiste, album, application, etat, position, duree, pochette (base64 au changement).
# Utilise l'API Windows GSMTC : Spotify, Deezer, VLC, navigateurs (YouTube, Deezer web...).

param(
  [int]$ParentPid = 0
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

function Write-Line($obj) {
  try {
    [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 4))
    [Console]::Out.Flush()
  } catch {}
}

try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamReference, Windows.Storage.Streams, ContentType=WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime]
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
  if (-not $asTaskGeneric) { throw 'API Windows indisponible' }
  # Conversion du flux WinRT (pochette) en flux .NET lisible.
  $asStreamForRead = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream]))
  if (-not $asStreamForRead) { throw 'API Windows indisponible' }
} catch {
  Write-Line @{ type = 'fatal'; message = "$($_.Exception.Message)" }
  exit 1
}

$ManagerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$PropsType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
$StreamType = [Windows.Storage.Streams.IRandomAccessStreamWithContentType]

function Await-Op($op, [Type]$resultType) {
  $task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
  if (-not $task.Wait(4000)) { throw 'Delai depasse' }
  return $task.Result
}

function Clean-AppName([string]$id) {
  if (-not $id) { return '' }
  $s = $id
  if ($s.Contains('!')) { $s = $s.Substring($s.LastIndexOf('!') + 1) }
  if ($s -match '^(?i)microsoft\.zunemusic') { return 'Lecteur multimedia' }
  if ($s -match '^(?i)spotify') { return 'Spotify' }
  if ($s -match '^(?i)deezer') { return 'Deezer' }
  if ($s -match '^(?i)chrome') { return 'Chrome' }
  if ($s -match '^(?i)msedge') { return 'Edge' }
  if ($s -match '^(?i)firefox') { return 'Firefox' }
  if ($s -match '^(?i)vlc') { return 'VLC' }
  if ($s -match '^(?i)music\.ui') { return 'Musique' }
  $s = $s -replace '(?i)\.exe$', ''
  return $s
}

# Lit la pochette (vignette) de la session : octets -> empreinte MD5 + base64.
# PowerShell ne sait pas appeler directement le flux WinRT (objet COM brut) :
# on passe par WindowsRuntimeStreamExtensions.AsStreamForRead.
function Read-Art($thumb) {
  $res = @{ hash = ''; mime = ''; base64 = '' }
  if ($null -eq $thumb) { return $res }
  try {
    $stream = Await-Op ($thumb.OpenReadAsync()) $StreamType
    if ($null -eq $stream) { return $res }
    $net = $asStreamForRead.Invoke($null, @(,$stream))
    $ms = New-Object System.IO.MemoryStream
    $net.CopyTo($ms)
    $net.Dispose()
    $bytes = $ms.ToArray()
    $ms.Dispose()
    if ($bytes.Length -le 0 -or $bytes.Length -gt 2000000) { return $res }
    $md5 = [System.Security.Cryptography.MD5]::Create()
    $res.hash = ([BitConverter]::ToString($md5.ComputeHash($bytes)) -replace '-', '').ToLowerInvariant()
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0x89 -and $bytes[1] -eq 0x50) { $res.mime = 'image/png' }
    elseif ($bytes.Length -ge 3 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) { $res.mime = 'image/jpeg' }
    else { $res.mime = 'image/jpeg' }
    $res.base64 = [Convert]::ToBase64String($bytes)
  } catch {}
  return $res
}

$lastKey = ''
$artHash = ''
$artMime = ''
$pendingArt = ''

while ($true) {
  # S'arrete tout seul si le serveur qui l'a lance n'existe plus.
  if ($ParentPid -gt 0) {
    if (-not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { break }
  }
  $status = 'none'
  $title = ''
  $artist = ''
  $album = ''
  $app = ''
  $position = 0.0
  $duration = 0.0
  try {
    $mgr = Await-Op ($ManagerType::RequestAsync()) $ManagerType
    $session = $null
    if ($null -ne $mgr) {
      $sessions = @($mgr.GetSessions())
      $current = $null
      try { $current = $mgr.GetCurrentSession() } catch {}
      # La session « courante » de Windows est celle que pilotent les touches multimedia
      # (lecture/pause, precedent, suivant) : on affiche la meme pour rester coherent.
      if ($null -ne $current) {
        $cst = 0
        try { $cst = [int]$current.GetPlaybackInfo().PlaybackStatus } catch {}
        if ($cst -ge 2) { $session = $current }
      }
      if ($null -eq $session) {
        $playing = $null
        $paused = $null
        foreach ($s in $sessions) {
          $st = 0
          try { $st = [int]$s.GetPlaybackInfo().PlaybackStatus } catch {}
          if ($st -eq 4 -or $st -eq 2) { $playing = $s; break }
          if ($st -eq 5 -and $null -eq $paused) { $paused = $s }
        }
        if ($null -ne $playing) { $session = $playing }
        elseif ($null -ne $paused) { $session = $paused }
        elseif ($sessions.Count -gt 0) { $session = $sessions[0] }
      }
    }
    if ($null -ne $session) {
      $pb = $null
      try { $pb = $session.GetPlaybackInfo() } catch {}
      if ($null -ne $pb) {
        switch ([int]$pb.PlaybackStatus) {
          4 { $status = 'playing' }
          2 { $status = 'playing' }
          5 { $status = 'paused' }
          3 { $status = 'stopped' }
          1 { $status = 'paused' }
          default { $status = 'none' }
        }
      }
      $props = $null
      try { $props = Await-Op ($session.TryGetMediaPropertiesAsync()) $PropsType } catch {}
      if ($null -ne $props) {
        $title = ([string]$props.Title).Trim()
        $artist = ([string]$props.Artist).Trim()
        $album = ([string]$props.AlbumTitle).Trim()
        try { $app = Clean-AppName ([string]$session.SourceAppUserModelId) } catch {}
        if (-not $title -and -not $artist) { $status = 'none' }
      } else {
        $status = 'none'
      }
      if ($status -ne 'none') {
        try {
          $tl = $session.GetTimelineProperties()
          $position = [Math]::Max(0.0, $tl.Position.TotalSeconds)
          $duration = [Math]::Max(0.0, ($tl.EndTime - $tl.StartTime).TotalSeconds)
          # Certains lecteurs n'actualisent la position que toutes les secondes :
          # on ajoute le temps ecoule depuis la derniere mise a jour quand ca joue.
          if ($status -eq 'playing') {
            $age = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalSeconds
            if ($age -gt 0 -and $age -lt 3600) { $position += $age }
          }
          if ($duration -gt 0 -and $position -gt $duration) { $position = $duration }
        } catch {}
      }
      if ($status -ne 'none') {
        $key = "$title|$artist|$album"
        if ($key -ne $lastKey) {
          $lastKey = $key
          $artHash = ''
          $artMime = ''
          $pendingArt = ''
          $art = @{ hash = ''; mime = ''; base64 = '' }
          try { $art = Read-Art $props.Thumbnail } catch {}
          if ($art.hash) {
            $artHash = $art.hash
            $artMime = $art.mime
            $pendingArt = $art.base64
          }
        }
      }
    }
  } catch {
    $status = 'none'
  }

  if ($status -eq 'none') {
    $title = ''
    $artist = ''
    $album = ''
    $app = ''
    $position = 0.0
    $duration = 0.0
    if ($lastKey -ne '') {
      $lastKey = ''
      $artHash = ''
      $artMime = ''
      $pendingArt = ''
    }
  }

  $out = @{
    type = 'media'
    status = $status
    title = $title
    artist = $artist
    album = $album
    app = $app
    position = [Math]::Round($position, 1)
    duration = [Math]::Round($duration, 1)
    artHash = $artHash
    artMime = $artMime
  }
  if ($pendingArt) {
    $out.artBase64 = $pendingArt
    $pendingArt = ''
  }
  $line = $out | ConvertTo-Json -Compress -Depth 4
  # Une ligne a chaque tour (1 s en lecture, 2 s sinon) : le serveur sait ainsi que le
  # script est toujours vivant et la position avance regulierement sur le telephone.
  try {
    [Console]::Out.WriteLine($line)
    [Console]::Out.Flush()
  } catch { break }

  if ($status -eq 'playing') { Start-Sleep -Milliseconds 1000 } else { Start-Sleep -Milliseconds 2000 }
}
