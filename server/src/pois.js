// Impor titik bawaan (SPBU, rumah sakit, terminal, rawan laka/macet/bencana, bengkel) dari server/src/data/*.json ke tabel markers.
// Aman diulang: titik yang sudah ada (judul sama, atau kategori sama dan jaraknya kurang dari ±45 m) dilewati.
import { parseMarker } from './validate.js'

// Kategori yang dibuat bila belum ada (yang sudah ada di database tidak diubah).
export const CATEGORIES = {
  'Rawan Laka': { color: '#dc2626', icon: '⚠️' },
  'Rawan Macet': { color: '#ea580c', icon: '🚦' },
  'Rawan Bencana': { color: '#0284c7', icon: '🌊' },
  SPBU: { color: '#ca8a04', icon: '⛽' },
  'Rumah Sakit': { color: '#db2777', icon: '➕' },
  Terminal: { color: '#4f46e5', icon: '🚌' },
  Bengkel: { color: '#64748b', icon: '🔧' },
}

/** Periksa semua baris data; mengembalikan { rows, errors } tanpa menyentuh database. */
export function prepare(list) {
  const rows = []
  const errors = []
  const seen = new Set()
  for (const [i, p] of list.entries()) {
    if (!CATEGORIES[p.category]) { errors.push(`#${i + 1} ${p.title}: kategori "${p.category}" tidak dikenal`); continue }
    const { value, error } = parseMarker({ ...p, category_id: 1 }) // category_id diganti saat disimpan
    if (error) { errors.push(`#${i + 1} ${p.title}: ${error}`); continue }
    const key = p.title.toLowerCase()
    if (seen.has(key)) { errors.push(`#${i + 1} ${p.title}: judul kembar di data`); continue }
    seen.add(key)
    rows.push({ ...value, category: p.category })
  }
  return { rows, errors }
}

/**
 * Masukkan ke database. Mengembalikan { added, skipped, moved }.
 * updateCoords: titik yang judulnya sudah ada dipindahkan ke koordinat di data (hanya lat/lng).
 * refresh: titik yang judulnya sudah ada disamakan dengan data (koordinat, radius, teks suara, deskripsi,
 * pengumuman suara); judul, kategori, status aktif, dan gambar tidak disentuh.
 */
export async function importPois(pool, list, { updateCoords = false, refresh = false } = {}) {
  const { rows, errors } = prepare(list)
  if (errors.length) throw new Error(`Data tidak valid:\n${errors.join('\n')}`)

  const client = await pool.connect()
  let added = 0
  let skipped = 0
  let moved = 0
  try {
    await client.query('BEGIN')
    const ids = {}
    for (const [name, c] of Object.entries(CATEGORIES)) {
      await client.query('INSERT INTO categories (name, color, icon) VALUES ($1,$2,$3) ON CONFLICT (name) DO NOTHING', [name, c.color, c.icon])
      ids[name] = (await client.query('SELECT id FROM categories WHERE name = $1', [name])).rows[0].id
    }
    for (const r of rows) {
      if (refresh) {
        const up = await client.query(
          `UPDATE markers SET lat = $2, lng = $3, trigger_radius = $4, voice_text = $5, description = $6, announce = $7, updated_at = now()
           WHERE lower(title) = lower($1)
             AND (lat <> $2 OR lng <> $3 OR trigger_radius <> $4 OR voice_text <> $5 OR description <> $6 OR announce <> $7)`,
          [r.title, r.lat, r.lng, r.trigger_radius, r.voice_text, r.description, r.announce],
        )
        if (up.rowCount) { moved += up.rowCount; continue }
      } else if (updateCoords) {
        const up = await client.query(
          `UPDATE markers SET lat = $2, lng = $3, updated_at = now()
           WHERE lower(title) = lower($1) AND (lat <> $2 OR lng <> $3)`,
          [r.title, r.lat, r.lng],
        )
        if (up.rowCount) { moved += up.rowCount; continue }
      }
      const dup = await client.query(
        `SELECT 1 FROM markers
         WHERE lower(title) = lower($1)
            OR (category_id = $2 AND abs(lat - $3) < 0.0004 AND abs(lng - $4) < 0.0004)
         LIMIT 1`,
        [r.title, ids[r.category], r.lat, r.lng],
      )
      if (dup.rowCount) { skipped++; continue }
      await client.query(
        'INSERT INTO markers (category_id, title, description, lat, lng, trigger_radius, voice_text, active, announce) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [ids[r.category], r.title, r.description, r.lat, r.lng, r.trigger_radius, r.voice_text, r.active, r.announce],
      )
      added++
    }
    await client.query('COMMIT')
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    client.release()
  }
  return { added, skipped, moved }
}
