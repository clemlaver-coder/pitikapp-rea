$ErrorActionPreference = "SilentlyContinue"
$out = @{ cpu = $null; cpuMax = $null }

# Source 1 : zone thermique ACPI de Windows
try {
  $zones = Get-CimInstance -Namespace root/WMI -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction Stop
  $vals = @()
  foreach ($z in $zones) {
    $c = [math]::Round(($z.CurrentTemperature / 10.0) - 273.15, 1)
    if ($c -gt 1 -and $c -lt 150) { $vals += $c }
  }
  if ($vals.Count -gt 0) {
    $avg = ($vals | Measure-Object -Average).Average
    $max = ($vals | Measure-Object -Maximum).Maximum
    $out.cpu = [math]::Round($avg, 1)
    $out.cpuMax = [math]::Round($max, 1)
  }
} catch {}

# Source 2 : LibreHardwareMonitor (ou OpenHardwareMonitor) s'il tourne sur le PC
foreach ($ns in @("root/LibreHardwareMonitor", "root/OpenHardwareMonitor")) {
  try {
    $sensors = Get-CimInstance -Namespace $ns -ClassName Sensor -ErrorAction Stop
    $cpuTemps = @()
    foreach ($s in $sensors) {
      if ($s.SensorType -eq "Temperature" -and $s.Value -ne $null -and $s.Name -match "CPU|Package|Core|Tctl|Tdie") {
        if ($s.Value -gt 1 -and $s.Value -lt 150) { $cpuTemps += [double]$s.Value }
      }
    }
    if ($cpuTemps.Count -gt 0) {
      $out.cpu = [math]::Round(($cpuTemps | Measure-Object -Average).Average, 1)
      $out.cpuMax = [math]::Round(($cpuTemps | Measure-Object -Maximum).Maximum, 1)
      break
    }
  } catch {}
}

$out | ConvertTo-Json -Compress
