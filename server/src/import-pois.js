// Pemakaian (di dalam kontainer api):  node src/import-pois.js [berkas.json]
// Bawaan: src/data/spbu-pertashop.json. Aman dijalankan berulang kali.
import { readFileSync } from 'node:fs'
import { pool, migrate } from './db.js'
import { importPois } from './pois.js'

const file = process.argv[2] ?? new URL('./data/spbu-pertashop.json', import.meta.url)
try {
  await migrate()
  const list = JSON.parse(readFileSync(file, 'utf8'))
  const { added, skipped } = await importPois(pool, list)
  console.log(`Selesai: ${added} titik ditambahkan, ${skipped} dilewati (sudah ada).`)
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
} finally {
  await pool.end()
}
