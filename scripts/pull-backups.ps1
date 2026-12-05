# Tarik backup dari server ke laptop ini. Hanya MENAMBAH berkas baru; salinan lama di laptop tidak pernah dihapus,
# jadi arsip di sini lebih panjang dari 14 backup otomatis yang disimpan server.
# Pakai: powershell -ExecutionPolicy Bypass -File scripts\pull-backups.ps1
# Syarat: kunci SSH khusus backup (~/.ssh/satlantas_backup) sudah terpasang di server (lihat deploy/README.md, "Salin backup ke laptop").
# Alamat dan user server TIDAK ditulis di sini (aturan proyek: tidak masuk Git). Isi lewat parameter atau variabel lingkungan
# (sekali saja, tetap untuk akun Windows ini): setx LILIN_SERVER "alamat-server" ; setx LILIN_USER "nama-user"  (lalu buka PowerShell baru)
param(
  [string]$Server = $env:LILIN_SERVER,
  [string]$User   = $env:LILIN_USER,
  [string]$Remote = '/opt/lilin/deploy/data/backups',
  [string]$Dest   = (Join-Path (Split-Path $PSScriptRoot -Parent) 'salinan-backup')
)
$ErrorActionPreference = 'Stop'
if (-not $Server -or -not $User) { Write-Error 'Isi -Server dan -User, atau variabel LILIN_SERVER dan LILIN_USER.'; exit 1 }
$key = Join-Path $env:USERPROFILE '.ssh\satlantas_backup'
$opts = @('-i', $key, '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15')

New-Item -ItemType Directory -Force $Dest | Out-Null

$names = & ssh @opts "$User@$Server" "ls -1 $Remote" 2>&1
if ($LASTEXITCODE -ne 0) { Write-Error "Gagal terhubung ke server: $names"; exit 1 }

$new = 0
foreach ($n in ($names | Where-Object { $_ -match '^backup-\d{8}-\d{6}-(manual|otomatis|sebelum-pulih)\.zip$' })) {
  $local = Join-Path $Dest $n
  if (Test-Path $local) { continue }
  & scp @opts "${User}@${Server}:$Remote/$n" "$local.part"
  if ($LASTEXITCODE -ne 0) { Remove-Item "$local.part" -ErrorAction SilentlyContinue; Write-Error "Gagal menyalin $n"; exit 1 }
  Move-Item "$local.part" $local
  $new++
  Write-Host "Disalin: $n"
}
$total = (Get-ChildItem $Dest -Filter 'backup-*.zip').Count
Write-Host "Selesai. $new berkas baru, total $total di $Dest"
