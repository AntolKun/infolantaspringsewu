// Pemakaian (di dalam kontainer api):  node src/import-pois.js [berkas.json] [--refresh | --update-coords]
// Bawaan: src/data/titik-bawaan.json. Aman dijalankan berulang kali.
// --update-coords: titik yang sudah ada (judul sama) dipindah ke koordinat di data; isi lainnya tidak diubah.
// --refresh: titik yang sudah ada disamakan dengan data (koordinat, radius, teks suara, deskripsi, pengumuman suara).
import { readFileSync } from 'node:fs'
import { pool, migrate } from './db.js'
import { importPois } from './pois.js'

const args = process.argv.slice(2)
const updateCoords = args.includes('--update-coords')
const refresh = args.includes('--refresh')
const file = args.find((a) => !a.startsWith('--')) ?? new URL('./data/titik-bawaan.json', import.meta.url)
try {
  await migrate()
  const list = JSON.parse(readFileSync(file, 'utf8'))
  const { added, skipped, moved } = await importPois(pool, list, { updateCoords, refresh })
  console.log(`Selesai: ${added} titik ditambahkan, ${moved} diperbarui, ${skipped} dilewati (sudah ada).`)
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
