// Pemakaian (di dalam kontainer api):  node src/import-pois.js [berkas.json] [--update-coords]
// Bawaan: src/data/spbu-pertashop.json. Aman dijalankan berulang kali.
// --update-coords: titik yang sudah ada (judul sama) dipindah ke koordinat di data; isi lainnya tidak diubah.
import { readFileSync } from 'node:fs'
import { pool, migrate } from './db.js'
import { importPois } from './pois.js'

const args = process.argv.slice(2)
const updateCoords = args.includes('--update-coords')
const file = args.find((a) => !a.startsWith('--')) ?? new URL('./data/spbu-pertashop.json', import.meta.url)
try {
  await migrate()
  const list = JSON.parse(readFileSync(file, 'utf8'))
  const { added, skipped, moved } = await importPois(pool, list, { updateCoords })
  console.log(`Selesai: ${added} titik ditambahkan, ${moved} dipindah koordinatnya, ${skipped} dilewati (sudah ada).`)
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
