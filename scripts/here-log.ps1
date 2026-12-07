# Catat data lalu lintas HERE (Traffic API v7, Flow) di titik yang sama dengan tomtom-log.ps1, ke CSV, untuk dibandingkan.
# Key dari variabel lingkungan HERE_API_KEY (tidak dicetak, tidak masuk berkas).
# KUOTA: paket gratis HERE = 5.000 permintaan/bulan. Satu putaran = 8 permintaan (+8 bila -Insiden). Skrip menampilkan jumlah yang terpakai.
# Pakai (contoh 3 jam, tiap 10 menit):  powershell -ExecutionPolicy Bypass -File scripts\here-log.ps1 -Jam 3 -Menit 10
# Uji satu putaran saja:                powershell -ExecutionPolicy Bypass -File scripts\here-log.ps1 -Sekali
# -Radius = jari-jari area per titik (meter): makin besar makin banyak ruas jalan terbaca dalam SATU permintaan.
param([double]$Jam = 3, [int]$Menit = 10, [int]$Radius = 500, [switch]$Insiden, [switch]$Sekali)
$ErrorActionPreference = 'Stop'
$key = $env:HERE_API_KEY
if (-not $key) { $key = [Environment]::GetEnvironmentVariable('HERE_API_KEY', 'User') }
if (-not $key) { Write-Error 'HERE_API_KEY belum diatur.'; exit 1 }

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
$file = Join-Path $dir ("here-{0}.csv" -f (Get-Date -Format 'yyyyMMdd-HHmm'))
'waktu,titik,segmen,rasio_min,jam_maks,yakin_rata,tutup,insiden' | Set-Content $file -Encoding utf8

$calls = 0
$until = (Get-Date).AddHours($Jam)
do {
  $now = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
  foreach ($p in $points) {
    $area = "circle:$($p[1]),$($p[2]);r=$Radius"
    try {
      $calls++
      $r = (Invoke-RestMethod -Uri "https://data.traffic.hereapi.com/v7/flow?in=$area&locationReferencing=shape&apiKey=$key" -TimeoutSec 20).results
      $n = @($r).Count
      if ($n -gt 0) {
        # kecepatan HERE dalam m/s; rasio = kecepatan sekarang / kecepatan lancar
        $ratios = @($r | Where-Object { $_.currentFlow.freeFlow -gt 0 } | ForEach-Object { $_.currentFlow.speed / $_.currentFlow.freeFlow })
        $minRatio = if ($ratios.Count) { [math]::Round(($ratios | Measure-Object -Minimum).Minimum, 2) } else { '' }
        $jam = [math]::Round(($r | ForEach-Object { $_.currentFlow.jamFactor } | Measure-Object -Maximum).Maximum, 1)
        $conf = [math]::Round(($r | ForEach-Object { $_.currentFlow.confidence } | Measure-Object -Average).Average, 2)
        $closed = [bool]($r | Where-Object { $_.currentFlow.traversability -and $_.currentFlow.traversability -ne 'open' })
      } else { $minRatio = ''; $jam = ''; $conf = ''; $closed = '' }
      $inc = ''
      if ($Insiden) {
        $calls++
        $ir = (Invoke-RestMethod -Uri "https://data.traffic.hereapi.com/v7/incidents?in=$area&locationReferencing=shape&apiKey=$key" -TimeoutSec 20).results
        $inc = @($ir).Count
      }
      "$now,$($p[0]),$n,$minRatio,$jam,$conf,$closed,$inc" | Add-Content $file -Encoding utf8
    } catch {
      $code = $_.Exception.Response.StatusCode.value__ # jangan cetak pesan penuh: bisa memuat URL beserta key
      "$now,$($p[0]),,,,,,GAGAL$code" | Add-Content $file -Encoding utf8
    }
  }
  Write-Host "[$now] sampel tercatat -> $file  (permintaan terpakai sesi ini: $calls dari kuota gratis 5000/bulan)"
  if ($Sekali) { break }
  Start-Sleep -Seconds ($Menit * 60)
} while ((Get-Date) -lt $until)
Write-Host "Selesai: $file, total permintaan sesi ini: $calls"
