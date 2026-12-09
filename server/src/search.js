// Pencarian tempat (autocomplete) lewat Photon. Aplikasi tidak memanggil Photon langsung, jadi sumbernya mudah diganti.
// ponytail: instance publik photon.komoot.io hanya untuk pemakaian wajar/pengembangan. Untuk produksi jalankan Photon sendiri
// (set PHOTON_URL) atau pakai penyedia berbayar; hanya fungsi searchPlaces() di file ini yang berubah.
const PHOTON = process.env.PHOTON_URL ?? 'https://photon.komoot.io'
export const PHOTON_URL = PHOTON
// Seluruh Indonesia (barat,selatan,timur,utara). Hasil di luar Lampung boleh muncul; pengguna dari luar daerah juga mencari tujuan.
// Catatan: rute (Valhalla) hanya mencakup Sumatra, jadi tujuan di luar itu bisa dicari tetapi tidak bisa dirutekan.
const BBOX = '95.0,-11.1,141.1,6.2'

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

/** Ubah satu hasil TomTom Search menjadi { label, sub, lat, lng, kind }, atau null bila tidak berguna. */
export function toPlaceTomTom(r) {
  const a = r?.address ?? {}
  const lat = r?.position?.lat
  const lng = r?.position?.lon
  const street = [a.streetName, a.streetNumber].filter(Boolean).join(' ')
  const label = r?.poi?.name ?? (street || a.municipalitySubdivision || a.municipality || '')
  if (!label || typeof lat !== 'number' || typeof lng !== 'number') return null

  const parts = [r?.poi && a.streetName ? a.streetName : null, a.municipalitySubdivision, a.municipality]
  const sub = [...new Set(parts.filter((p) => p && p !== label))].slice(0, 3).join(', ') || a.countrySubdivision || ''
  const kind = r.type === 'Street' ? 'jalan' : r.type === 'Geography' ? 'wilayah' : 'tempat'
  return { source: 'place', label, sub, lat, lng, kind }
}

const cache = new Map() // key → { t, v }
const TTL = 10 * 60_000
const MAX_CACHE = 500

async function viaPhoton(q, near, fetchImpl) {
  const url = new URL('/api/', PHOTON)
  url.searchParams.set('q', q)
  url.searchParams.set('limit', '8')
  url.searchParams.set('bbox', BBOX)
  if (near) {
    url.searchParams.set('lat', String(near.lat)) // utamakan hasil yang dekat pengguna
    url.searchParams.set('lon', String(near.lng))
  }
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Satlantas-Lampung-Map/0.1' } })
  if (!res.ok) throw new Error(`Photon ${res.status}`)
  const data = await res.json()
  return dedupe((data.features ?? []).map(toPlace).filter(Boolean))
}

async function viaTomTom(q, near, key, fetchImpl) {
  const url = new URL(`https://api.tomtom.com/search/2/search/${encodeURIComponent(q)}.json`)
  url.searchParams.set('countrySet', 'ID')
  url.searchParams.set('limit', '10')
  url.searchParams.set('typeahead', 'true') // hasil untuk kata yang belum selesai diketik
  url.searchParams.set('language', 'id-ID')
  // lokasi pengguna (atau pusat Lampung) hanya untuk mengutamakan hasil yang dekat; tanpa radius, jadi hasil jauh tetap boleh muncul
  url.searchParams.set('lat', String(near?.lat ?? -5.0))
  url.searchParams.set('lon', String(near?.lng ?? 105.0))
  url.searchParams.set('key', key)
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(6000) })
  if (!res.ok) throw new Error(`TomTom Search ${res.status}`) // jangan sertakan URL: berisi key
  const data = await res.json()
  return dedupe((data.results ?? []).map(toPlaceTomTom).filter(Boolean)).slice(0, 8)
}

/**
 * Pencarian tempat dengan penyedia yang dipilih admin ("photon" atau "tomtom"). Bila yang dipilih gagal,
 * otomatis mencoba yang lain (selama tersedia), supaya pencarian tidak mati hanya karena satu penyedia padam.
 * opts: { provider, tomtomKey, canUseTomTom(): bool, onTomTomCall(): void, fetchImpl }
 */
export async function searchPlaces(q, near, opts = {}) {
  const { provider = 'photon', tomtomKey = '', canUseTomTom = () => true, onTomTomCall = () => {}, fetchImpl = fetch } = opts
  const tomtomOk = () => !!tomtomKey && canUseTomTom()
  const order = provider === 'tomtom' && tomtomOk() ? ['tomtom', 'photon'] : ['photon', ...(tomtomOk() ? ['tomtom'] : [])]

  const key = `${order[0]}|${q.toLowerCase()}|${near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : ''}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.t < TTL) return hit.v

  let lastError
  for (const who of order) {
    try {
      let v
      if (who === 'tomtom') {
        if (!canUseTomTom()) throw new Error('batas harian pencarian TomTom tercapai')
        onTomTomCall()
        v = await viaTomTom(q, near, tomtomKey, fetchImpl)
      } else {
        v = await viaPhoton(q, near, fetchImpl)
      }
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value) // buang yang paling lama
      cache.set(key, { t: Date.now(), v })
      return v
    } catch (e) {
      lastError = e
    }
  }
  throw lastError
}
