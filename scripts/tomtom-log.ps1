# Catat data lalu lintas TomTom di beberapa titik secara berkala ke CSV, untuk menilai apakah datanya real-time di Lampung.
# Key dari variabel lingkungan TOMTOM_KEY (tidak dicetak, tidak masuk berkas).
# Pakai (contoh 3 jam, tiap 5 menit):  powershell -ExecutionPolicy Bypass -File scripts\tomtom-log.ps1 -Jam 3 -Menit 5
# Uji satu putaran saja:               powershell -ExecutionPolicy Bypass -File scripts\tomtom-log.ps1 -Sekali
param([double]$Jam = 3, [int]$Menit = 5, [switch]$Sekali)
$ErrorActionPreference = 'Stop'
$key = $env:TOMTOM_KEY
if (-not $key) { $key = [Environment]::GetEnvironmentVariable('TOMTOM_KEY', 'User') }
if (-not $key) { Write-Error 'TOMTOM_KEY belum diatur.'; exit 1 }

$points = @(
  @('Jakarta Sudirman',       -6.2088, 106.8228),
  @('Jakarta Gatot Subroto',  -6.2350, 106.8230),
  @('Bandar Lampung pusat',   -5.4292, 105.2610),
  @('Bandar Lampung Rajabasa',-5.3640, 105.2330),
  @('Pringsewu pusat',        -5.3585, 104.9740),
  @('Metro pusat',            -5.1130, 105.3070),
  @('Jalinsum Bakauheni',     -5.8690, 105.7420),
  @('Gedong Tataan',          -5.1940, 105.0540)
)

$dir = Join-Path (Split-Path $PSScriptRoot -Parent) 'data-uji'
New-Item -ItemType Directory -Force $dir | Out-Null
$file = Join-Path $dir ("tomtom-{0}.csv" -f (Get-Date -Format 'yyyyMMdd-HHmm'))
'waktu,titik,sekarang,lancar,rasio,yakin,tutup,kelas' | Set-Content $file -Encoding utf8

$until = (Get-Date).AddHours($Jam)
do {
  $now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  foreach ($p in $points) {
    $url = "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=$($p[1]),$($p[2])&unit=KMPH&key=$key"
    try {
      $f = (Invoke-RestMethod -Uri $url -TimeoutSec 20).flowSegmentData
      $ratio = if ($f.freeFlowSpeed -gt 0) { [math]::Round($f.currentSpeed / $f.freeFlowSpeed, 2) } else { '' }
      "$now,$($p[0]),$($f.currentSpeed),$($f.freeFlowSpeed),$ratio,$($f.confidence),$($f.roadClosure),$($f.frc)" | Add-Content $file -Encoding utf8
    } catch {
      "$now,$($p[0]),,,,,,GAGAL$($_.Exception.Response.StatusCode.value__)" | Add-Content $file -Encoding utf8
    }
  }
  Write-Host "[$now] sampel tercatat -> $file"
  if ($Sekali) { break }
  Start-Sleep -Seconds ($Menit * 60)
} while ((Get-Date) -lt $until)
Write-Host "Selesai: $file"
