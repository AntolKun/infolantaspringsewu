// Aturan status jalan: manual yang masih berlaku > otomatis (data lalu lintas) yang masih segar > "belum dipantau".
// Murni (tanpa database/jaringan) supaya mudah diuji.

export const FRESH_MS = 30 * 60 * 1000 // data otomatis lebih tua dari ini dianggap basi
export const LANCAR_MIN = 0.75 // kecepatan ≥75% dari normal → lancar
export const PADAT_MIN = 0.5 // 50–75% → padat, di bawahnya → macet
const HYST = 0.05 // membaik harus melewati batas +5% supaya status tidak berkedip

const RANK = { lancar: 0, padat: 1, macet: 2, tutup: 3 }

/** Status dari rasio kecepatan (sekarang / normal), dengan histeresis terhadap status otomatis sebelumnya. */
export function classify(ratio, prev = null) {
  const raw = ratio >= LANCAR_MIN ? 'lancar' : ratio >= PADAT_MIN ? 'padat' : 'macet'
  if (prev && RANK[prev] < 3 && RANK[prev] > RANK[raw]) {
    // sebelumnya lebih buruk: baru dianggap membaik bila rasio sudah jelas di atas batasnya
    const bar = prev === 'macet' ? PADAT_MIN : LANCAR_MIN
    if (ratio < bar + HYST) return prev
  }
  return raw
}

/** Ringkas hasil beberapa titik: satu suara per ruas jalan (dedupe), abaikan data berkeyakinan rendah, ambil yang terburuk. */
export function summarize(points) {
  const seen = new Set()
  const usable = []
  for (const p of points) {
    if (!p) continue
    if (seen.has(p.key)) continue
    seen.add(p.key)
    if (p.closed) usable.push({ ratio: 0, closed: true })
    else if (p.confidence >= 0.5 && p.free > 0) usable.push({ ratio: Math.min(1, p.current / p.free), closed: false })
  }
  if (!usable.length) return null
  if (usable.some((u) => u.closed)) return { ratio: 0, closed: true, segments: usable.length }
  return { ratio: Math.min(...usable.map((u) => u.ratio)), closed: false, segments: usable.length }
}

export function autoNote(status, ratio) {
  if (status === 'tutup') return 'Ditandai tertutup oleh data lalu lintas (otomatis)'
  if (status === 'lancar') return ''
  return `Otomatis: kecepatan ±${Math.round(ratio * 100)}% dari normal`
}

/**
 * Status yang ditampilkan untuk satu ruas (koridor atau jalur alternatif).
 * `source`: manual | otomatis | belum (otomatis menyala tapi tidak ada data segar) | bawaan (otomatis mati).
 */
export function effective(row, { autoOn, now = Date.now() }) {
  const until = row.status_until ? new Date(row.status_until).getTime() : null
  if (row.status !== 'lancar' && (until === null || until > now)) {
    return { status: row.status, status_note: row.status_note, status_until: row.status_until, source: 'manual' }
  }
  if (!autoOn) return { status: 'lancar', status_note: '', status_until: null, source: 'bawaan' }
  const at = row.auto_at ? new Date(row.auto_at).getTime() : 0
  if (row.auto_status && now - at < FRESH_MS) {
    return { status: row.auto_status, status_note: autoNote(row.auto_status, row.auto_ratio ?? 0), status_until: null, source: 'otomatis' }
  }
  return { status: 'lancar', status_note: '', status_until: null, source: 'belum' }
}

const R = 6371000
const rad = (d) => (d * Math.PI) / 180
export function meters(a, b) {
  const dLat = rad(b[0] - a[0])
  const dLng = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Titik contoh sepanjang garis [[lat,lng],…]: tiap ±spacing meter, paling banyak `max`, dibagi rata dan tidak di ujung persis. */
export function samplePoints(geometry, spacing = 1500, max = 4) {
  if (!Array.isArray(geometry) || geometry.length < 2) return []
  const seg = []
  let total = 0
  for (let i = 1; i < geometry.length; i++) {
    const d = meters(geometry[i - 1], geometry[i])
    seg.push(d)
    total += d
  }
  if (total === 0) return [geometry[0]]
  const n = Math.max(1, Math.min(max, Math.round(total / spacing)))
  const out = []
  for (let k = 0; k < n; k++) {
    let target = ((k + 0.5) / n) * total
    let i = 0
    while (i < seg.length - 1 && target > seg[i]) { target -= seg[i]; i++ }
    const t = seg[i] === 0 ? 0 : Math.min(1, target / seg[i])
    out.push([geometry[i][0] + (geometry[i + 1][0] - geometry[i][0]) * t, geometry[i][1] + (geometry[i + 1][1] - geometry[i][1]) * t])
  }
  return out
}
