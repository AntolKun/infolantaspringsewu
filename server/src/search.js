// Pencarian tempat (autocomplete) lewat Photon. Aplikasi tidak memanggil Photon langsung, jadi sumbernya mudah diganti.
// ponytail: instance publik photon.komoot.io hanya untuk pemakaian wajar/pengembangan. Untuk produksi jalankan Photon sendiri
// (set PHOTON_URL) atau pakai penyedia berbayar; hanya fungsi searchPlaces() di file ini yang berubah.
const PHOTON = process.env.PHOTON_URL ?? 'https://photon.komoot.io'
export const PHOTON_URL = PHOTON
const BBOX = '103.4,-6.4,106.2,-3.4' // Lampung + margin, sama dengan wilayah layanan rute

/** Bentuk baku kata pencarian untuk dicatat (huruf kecil, spasi tunggal); null bila terlalu pendek. */
export function missKey(q) {
  const k = String(q ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  return k.length >= 3 && k.length <= 80 ? k : null
}

/** Ubah satu fitur Photon menjadi { label, sub, lat, lng, kind }, atau null bila tidak berguna. */
export function toPlace(f) {
  const p = f?.properties ?? {}
  const [lng, lat] = f?.geometry?.coordinates ?? []
  const label = p.name ?? [p.street, p.housenumber].filter(Boolean).join(' ')
  if (!label || typeof lat !== 'number' || typeof lng !== 'number') return null

  const parts = [p.street && p.street !== label ? p.street : null, p.district, p.city ?? p.county]
  const sub = [...new Set(parts.filter(Boolean))].slice(0, 3).join(', ') || p.state || ''
  const kind = p.osm_key === 'highway' ? 'jalan' : p.osm_key === 'place' || p.osm_key === 'boundary' ? 'wilayah' : 'tempat'
  return { source: 'place', label, sub, lat, lng, kind }
}

/** Buang hasil kembar (nama + lokasi teks sama), misalnya potongan jalan tol yang sama berkali-kali. */
export function dedupe(list) {
  const seen = new Set()
  return list.filter((r) => {
    const k = `${r.label}|${r.sub}`.toLowerCase()
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

const cache = new Map() // key → { t, v }
const TTL = 10 * 60_000
const MAX_CACHE = 500

export async function searchPlaces(q, near) {
  const key = `${q.toLowerCase()}|${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ''}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.t < TTL) return hit.v

  const url = new URL('/api/', PHOTON)
  url.searchParams.set('q', q)
  url.searchParams.set('limit', '8')
  url.searchParams.set('bbox', BBOX)
  if (near) {
    url.searchParams.set('lat', String(near.lat)) // utamakan hasil yang dekat pengguna
    url.searchParams.set('lon', String(near.lng))
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Satlantas-Lampung-Map/0.1' } })
  if (!res.ok) throw new Error(`Photon ${res.status}`)
  const data = await res.json()
  const v = dedupe((data.features ?? []).map(toPlace).filter(Boolean))

  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value) // buang yang paling lama
  cache.set(key, { t: Date.now(), v })
  return v
}
