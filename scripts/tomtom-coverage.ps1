# Uji cakupan data lalu lintas TomTom di titik-titik Lampung (dan satu titik pembanding di Jakarta).
# Key dibaca dari variabel lingkungan TOMTOM_KEY (tidak pernah ditulis di berkas atau Git, dan tidak dicetak).
# Pakai: powershell -ExecutionPolicy Bypass -File scripts\tomtom-coverage.ps1
$ErrorActionPreference = 'Stop'
$key = $env:TOMTOM_KEY
if (-not $key) { $key = [Environment]::GetEnvironmentVariable('TOMTOM_KEY', 'User') }
if (-not $key) { Write-Error 'TOMTOM_KEY belum diatur.'; exit 1 }

# nama, lat, lng (titik di jalan utama; TomTom memilih ruas jalan terdekat)
$points = @(
  @('Pembanding: Jakarta, Sudirman', -6.2088, 106.8228),
  @('Bandar Lampung, pusat kota',   -5.4292, 105.2610),
  @('Pringsewu, pusat kota',        -5.3585, 104.9740),
  @('Metro, pusat kota',            -5.1130, 105.3070),
  @('Jalinsum dekat Bakauheni',     -5.8690, 105.7420),
  @('Gedong Tataan (jalinbar)',     -5.1940, 105.0540)
)

$rows = foreach ($p in $points) {
  $url = "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=$($p[1]),$($p[2])&unit=KMPH&key=$key"
  try {
    $r = Invoke-RestMethod -Uri $url -TimeoutSec 20
    $f = $r.flowSegmentData
    $ratio = if ($f.freeFlowSpeed -gt 0) { [math]::Round($f.currentSpeed / $f.freeFlowSpeed, 2) } else { $null }
    [pscustomobject]@{ Titik = $p[0]; Hasil = 'ADA'; Sekarang = "$($f.currentSpeed) km/j"; Lancar = "$($f.freeFlowSpeed) km/j"; Rasio = $ratio; Yakin = $f.confidence; Tutup = $f.roadClosure; KelasJalan = $f.frc }
  } catch {
    # jangan cetak $_.Exception.Message penuh: bisa memuat URL beserta key
    $code = $_.Exception.Response.StatusCode.value__
    [pscustomobject]@{ Titik = $p[0]; Hasil = "GAGAL ($code)"; Sekarang = ''; Lancar = ''; Rasio = ''; Yakin = ''; Tutup = ''; KelasJalan = '' }
  }
}
$rows | Format-Table -AutoSize

# --- Uji pencarian tempat (Search API / Fuzzy Search): apakah tempat yang tidak ada di OSM ketemu di TomTom? ---
$queries = @('Katedral Kristus Raja Tanjungkarang', 'Gereja Katedral Bandar Lampung', 'RSUD Pringsewu', 'Pasar Pringsewu', 'Pelabuhan Bakauheni', 'Polres Pringsewu')
Write-Host "`n=== Pencarian tempat ==="
foreach ($q in $queries) {
  $u = "https://api.tomtom.com/search/2/search/$([uri]::EscapeDataString($q)).json?countrySet=ID&limit=3&lat=-5.4&lon=105.2&radius=150000&key=$key"
  try {
    $res = (Invoke-RestMethod -Uri $u -TimeoutSec 20).results
    Write-Host "`n'$q' -> $($res.Count) hasil"
    foreach ($x in $res) {
      $name = if ($x.poi) { $x.poi.name } else { $x.address.freeformAddress }
      Write-Host ("  - {0} | {1} | ({2}, {3}) | skor {4}" -f $name, $x.address.municipality, [math]::Round($x.position.lat, 4), [math]::Round($x.position.lon, 4), [math]::Round($x.score, 1))
    }
  } catch {
    Write-Host "`n'$q' -> GAGAL ($($_.Exception.Response.StatusCode.value__))"
  }
}
Write-Host ''
Write-Host 'Baca: Rasio = kecepatan sekarang / kecepatan lancar (1.0 = lancar). Yakin = 0..1 (kepercayaan data). 403 = key salah/produk belum aktif. 400 = tidak ada ruas jalan di dekat titik.'
