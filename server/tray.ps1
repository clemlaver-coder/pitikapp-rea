# Pitikapp Rea - icone de notification.
# Lance le serveur en arriere-plan, sans fenetre dans la barre des taches.
# L'icone se trouve pres de l'horloge (zone de notification, souvent dans les icones masquees).
# Clic sur l'icone : ouvrir le tableau de bord.
# Menu : Adresse du PC, Ouvrir le journal, Redemarrer le serveur, Arreter le serveur.

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here
$port = if ($env:PORT) { $env:PORT } else { '45800' }
$log = Join-Path $here 'server.log'
$errLog = Join-Path $here 'server-error.log'
$trayErrLog = Join-Path $here 'tray-error.log'
$url = "http://localhost:$port/"

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

# Menu sombre, assorti a la barre des taches sombre de Windows.
Add-Type -ReferencedAssemblies 'System.Windows.Forms', 'System.Drawing' -TypeDefinition @"
using System.Drawing;
using System.Windows.Forms;
public class PitikMenuColors : ProfessionalColorTable
{
    static readonly Color Fond = Color.FromArgb(43, 43, 43);
    static readonly Color Survol = Color.FromArgb(72, 72, 78);
    public override Color ToolStripDropDownBackground { get { return Fond; } }
    public override Color MenuBorder { get { return Color.FromArgb(70, 70, 70); } }
    public override Color MenuItemSelected { get { return Survol; } }
    public override Color MenuItemBorder { get { return Survol; } }
    public override Color MenuItemSelectedGradientBegin { get { return Survol; } }
    public override Color MenuItemSelectedGradientEnd { get { return Survol; } }
    public override Color MenuItemPressedGradientBegin { get { return Survol; } }
    public override Color MenuItemPressedGradientEnd { get { return Survol; } }
    public override Color ImageMarginGradientBegin { get { return Fond; } }
    public override Color ImageMarginGradientMiddle { get { return Fond; } }
    public override Color ImageMarginGradientEnd { get { return Fond; } }
    public override Color SeparatorDark { get { return Color.FromArgb(75, 75, 75); } }
    public override Color SeparatorLight { get { return Fond; } }
}
"@

$proc = $null
$notify = $null
$timer = $null
$stopping = $false

function Show-Info([string]$text, [string]$title, [System.Windows.Forms.MessageBoxIcon]$icon = [System.Windows.Forms.MessageBoxIcon]::Information) {
  [void][System.Windows.Forms.MessageBox]::Show($text, $title, [System.Windows.Forms.MessageBoxButtons]::OK, $icon)
}

function Open-Url([string]$target) {
  # explorer.exe ouvre le lien depuis le bureau : le navigateur ne demarre pas en administrateur.
  Start-Process -FilePath 'explorer.exe' -ArgumentList $target
}

function Start-PitikServer {
  # Serveur Node en arriere-plan : aucune fenetre. La sortie va dans server.log et server-error.log.
  # PITIK_PARENT_PID : le serveur s'arrete si cette icone est fermee de force (pas de serveur orphelin sur le port).
  $env:PITIK_PARENT_PID = [string]$PID
  try {
    Start-Process -FilePath $node.Source -ArgumentList 'server/index.js' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $errLog -PassThru
  }
  finally {
    Remove-Item Env:PITIK_PARENT_PID -ErrorAction SilentlyContinue
  }
}

try {
  # Une seule icone et un seul serveur a la fois (par session Windows).
  $createdNew = $false
  $mutex = New-Object System.Threading.Mutex($true, 'Local\PitikappReaServeur', [ref]$createdNew)
  if (-not $createdNew) {
    Show-Info "Le serveur Pitikapp tourne déjà.`n`nSon icône est près de l'horloge, dans les icônes masquées (petit chevron à côté de l'heure)." 'Pitikapp Rea'
    exit 0
  }

  $node = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $node) {
    Show-Info "Node.js est introuvable sur ce PC.`n`nInstallez Node.js (https://nodejs.org), puis relancez server\start-server.bat." 'Pitikapp Rea' 'Error'
    exit 1
  }

  # Serveur Node en arriere-plan, sans fenetre (voir Start-PitikServer).
  $proc = Start-PitikServer

  $iconPath = Join-Path $here 'pitikapp.ico'
  if (Test-Path $iconPath) { $icon = New-Object System.Drawing.Icon($iconPath) } else { $icon = [System.Drawing.SystemIcons]::Application }

  $notify = New-Object System.Windows.Forms.NotifyIcon
  $notify.Icon = $icon
  $notify.Text = "Pitikapp Rea - serveur (port $port)"

  $menu = New-Object System.Windows.Forms.ContextMenuStrip
  $menu.BackColor = [System.Drawing.Color]::FromArgb(43, 43, 43)
  $menu.ForeColor = [System.Drawing.Color]::White
  $menu.Renderer = New-Object System.Windows.Forms.ToolStripProfessionalRenderer(New-Object PitikMenuColors)
  $itemOpen = New-Object System.Windows.Forms.ToolStripMenuItem('Ouvrir le tableau de bord')
  $itemOpen.Font = New-Object System.Drawing.Font($itemOpen.Font, [System.Drawing.FontStyle]::Bold)
  $itemAddr = New-Object System.Windows.Forms.ToolStripMenuItem('Adresse du PC')
  $itemLog = New-Object System.Windows.Forms.ToolStripMenuItem('Ouvrir le journal')
  $itemRestart = New-Object System.Windows.Forms.ToolStripMenuItem('Redémarrer le serveur')
  $itemStop = New-Object System.Windows.Forms.ToolStripMenuItem('Arrêter le serveur')
  [void]$menu.Items.Add($itemOpen)
  [void]$menu.Items.Add($itemAddr)
  [void]$menu.Items.Add($itemLog)
  [void]$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator))
  [void]$menu.Items.Add($itemRestart)
  [void]$menu.Items.Add($itemStop)
  $notify.ContextMenuStrip = $menu

  $itemOpen.add_Click({ Open-Url $url })

  $itemAddr.add_Click({
    $addrs = @()
    try {
      $nics = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | Where-Object {
        $_.OperationalStatus -eq [System.Net.NetworkInformation.OperationalStatus]::Up -and
        $_.NetworkInterfaceType -ne [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback
      }
      # Priorite aux cartes qui ont une passerelle (le Wi-Fi ou l'Ethernet du domicile), pas les cartes virtuelles.
      $lan = @($nics | Where-Object { $_.GetIPProperties().GatewayAddresses.Count -gt 0 })
      if ($lan.Count -eq 0) { $lan = @($nics) }
      foreach ($nic in $lan) {
        foreach ($u in $nic.GetIPProperties().UnicastAddresses) {
          if ($u.Address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and $u.Address.IPAddressToString -notlike '169.254.*') {
            $addrs += $u.Address.IPAddressToString
          }
        }
      }
    } catch {}
    $addrs = @($addrs | Select-Object -Unique)
    if ($addrs.Count -eq 0) { $addrs = @('localhost') }
    $lines = ($addrs | ForEach-Object { "   $_`:$port" }) -join "`n"
    Show-Info "Adresse à saisir dans l'application du téléphone :`n`n$lines`n`nPar câble USB, si le débogage USB est activé sur le téléphone, l'application se connecte toute seule :`n   127.0.0.1:$port`n(elle essaie le câble d'abord, puis le Wi-Fi)`n`nTableau de bord sur ce PC :`n$url`n`nLe téléphone et le PC doivent être sur le même Wi-Fi, ou reliés par câble USB." 'Pitikapp Rea - Adresse du PC'
  })

  $itemLog.add_Click({
    if (Test-Path $log) { Start-Process -FilePath 'notepad.exe' -ArgumentList ('"' + $log + '"') }
  })

  $itemRestart.add_Click({
    # Relance le serveur Node : il reprend les fichiers a jour (pont USB, journal, interface).
    $old = $script:proc
    try {
      if ($old -and -not $old.HasExited) {
        try { Stop-Process -Id $old.Id -Force -ErrorAction SilentlyContinue } catch {}
        $limit = (Get-Date).AddSeconds(5)
        while (-not $old.HasExited -and (Get-Date) -lt $limit) { Start-Sleep -Milliseconds 50 }
        if (-not $old.HasExited) { throw "L'ancien serveur (PID $($old.Id)) ne s'arrête pas." }
      }
      # Laisse Windows liberer le port et le journal avant de relancer.
      Start-Sleep -Milliseconds 250
      $script:proc = Start-PitikServer
    } catch {
      try { Add-Content -Path $trayErrLog -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' Redemarrage du serveur : ' + $_.Exception.ToString()) -Encoding UTF8 } catch {}
      # Si l'ancien serveur tourne encore, le minuteur ne detecte rien : on previent ici.
      # Sinon le minuteur affiche le message d'arret et retire l'icone.
      if ($old -and -not $old.HasExited) {
        Show-Info "Le serveur Pitikapp n'a pas pu redémarrer.`n`n$($_.Exception.Message)`n`nDétails : server\tray-error.log" 'Pitikapp Rea' 'Warning'
      }
    }
  })

  $itemStop.add_Click({
    $script:stopping = $true
    try { if ($script:proc -and -not $script:proc.HasExited) { Stop-Process -Id $script:proc.Id -Force -ErrorAction SilentlyContinue } } catch {}
    [System.Windows.Forms.Application]::Exit()
  })

  $notify.add_MouseDoubleClick({
    param($sender, $e)
    if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { Open-Url $url }
  })

  # Surveille le serveur : s'il s'arrete tout seul (port deja pris...), affiche un message et retire l'icone.
  $timer = New-Object System.Windows.Forms.Timer
  $timer.Interval = 800
  $timer.add_Tick({
    if ($script:stopping) { return }
    if ($script:proc.HasExited) {
      $script:timer.Stop()
      $script:notify.Visible = $false
      Show-Info "Le serveur Pitikapp s'est arrêté.`n`nLe port $port est peut-être déjà utilisé : une ancienne fenêtre « Pitikapp Rea - Serveur » est encore ouverte.`nFermez-la, puis relancez server\start-server.bat (ou server\start-server-admin.bat).`n`nDétails : server\server-error.log" 'Pitikapp Rea' 'Warning'
      [System.Windows.Forms.Application]::Exit()
    }
  })

  $notify.Visible = $true
  $timer.Start()
  [System.Windows.Forms.Application]::Run()
}
catch {
  try { Add-Content -Path $trayErrLog -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $_.Exception.ToString()) -Encoding UTF8 } catch {}
  try { Show-Info "L'icône du serveur Pitikapp n'a pas pu démarrer.`n`n$($_.Exception.Message)`n`nDétails : server\tray-error.log" 'Pitikapp Rea' 'Error' } catch {}
  exit 1
}
finally {
  if ($timer) { try { $timer.Stop(); $timer.Dispose() } catch {} }
  if ($notify) { try { $notify.Visible = $false; $notify.Dispose() } catch {} }
  if ($proc -and -not $proc.HasExited) { try { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue } catch {} }
}
