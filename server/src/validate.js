const str = (v) => (typeof v === 'string' ? v.trim() : '')
const inRange = (lat, lng) => lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180

// Semua parse* mengembalikan { value } atau { error }.
export function parseMarker(b) {
  const title = str(b.title)
  const lat = Number(b.lat)
  const lng = Number(b.lng)
  const radius = b.trigger_radius === undefined ? 100 : Number(b.trigger_radius)
  const category_id = Number(b.category_id)

  if (!title) return { error: 'Judul wajib diisi' }
  if (!Number.isInteger(category_id)) return { error: 'Kategori wajib dipilih' }
  if (!inRange(lat, lng)) return { error: 'Koordinat tidak valid' }
  if (!Number.isInteger(radius) || radius < 10 || radius > 5000) return { error: 'Radius harus 10–5000 meter' }

  return {
    value: {
      category_id, title, lat, lng,
      description: str(b.description),
      trigger_radius: radius,
      voice_text: str(b.voice_text),
      active: b.active !== false,
      announce: b.announce !== false,
    },
  }
}

// Wilayah layanan rute (Lampung + margin), sama dengan cakupan peta lokal.
const SERVICE = { south: -6.4, north: -3.4, west: 103.4, east: 106.2 }
const inService = (p) => p && p.lat >= SERVICE.south && p.lat <= SERVICE.north && p.lng >= SERVICE.west && p.lng <= SERVICE.east

export function parseRoute(b) {
  const point = (p) => (p ? { lat: Number(p.lat), lng: Number(p.lng) } : null)
  const from = point(b.from)
  const to = point(b.to)
  if (!inService(from)) return { error: 'Titik awal di luar wilayah layanan (Lampung)' }
  if (!inService(to)) return { error: 'Tujuan di luar wilayah layanan (Lampung)' }
  // garis yang harus dilalui rute (mis. jalur alternatif); opsional
  let along = null
  if (b.along !== undefined && b.along !== null) {
    const g = parseGeometry(b.along)
    if (g.error) return { error: g.error }
    along = g.value
  }
  return { value: { from, to, along } }
}

/** Garis [[lat, lng], ...] di dalam wilayah layanan, 2–5000 titik, dibulatkan 6 desimal. */
export function parseGeometry(g) {
  if (!Array.isArray(g) || g.length < 2 || g.length > 5000) return { error: 'Garis harus berisi 2–5000 titik' }
  const out = []
  for (const p of g) {
    const pt = Array.isArray(p) ? { lat: Number(p[0]), lng: Number(p[1]) } : null
    if (!inService(pt)) return { error: 'Ada titik di luar wilayah layanan (Lampung)' }
    out.push([+pt.lat.toFixed(6), +pt.lng.toFixed(6)])
  }
  return { value: out }
}

export function parseCorridor(b) {
  const name = str(b.name)
  if (!name || name.length > 80) return { error: 'Nama wajib diisi (maks 80 karakter)' }
  const g = parseGeometry(b.geometry)
  if (g.error) return g
  return { value: { name, description: str(b.description), geometry: g.value, active: b.active !== false } }
}

export const parseAlt = parseCorridor // bentuknya sama: nama, keterangan, garis, aktif

export const STATUSES = ['lancar', 'padat', 'macet', 'tutup']

/** Status koridor + catatan + lama berlaku (jam; null = sampai diubah). */
export function parseStatus(b) {
  const status = str(b.status)
  if (!STATUSES.includes(status)) return { error: 'Status tidak valid' }
  const note = str(b.note)
  if (note.length > 200) return { error: 'Catatan maksimal 200 karakter' }
  let hours = null
  if (b.hours !== null && b.hours !== undefined) {
    hours = Number(b.hours)
    if (!Number.isInteger(hours) || hours < 1 || hours > 72) return { error: 'Lama berlaku harus 1–72 jam' }
  }
  return { value: { status, note, hours: status === 'lancar' ? null : hours } }
}

export function parseCategory(b) {
  const name = str(b.name)
  const color = str(b.color)
  const icon = str(b.icon)
  if (!name || name.length > 40) return { error: 'Nama wajib diisi (maks 40 karakter)' }
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) return { error: 'Warna tidak valid' }
  if (!icon || [...icon].length > 8) return { error: 'Ikon wajib diisi (satu emoji)' }
  return { value: { name, color, icon } }
}

export function parseSettings(b) {
  const map_provider = str(b.map_provider)
  const basemap = str(b.basemap)
  const google_maps_key = str(b.google_maps_key)
  const tile_url = str(b.tile_url)
  const center_lat = Number(b.center_lat)
  const center_lng = Number(b.center_lng)
  const zoom = Number(b.zoom)
  const traffic_layer = b.traffic_layer === undefined ? 'off' : str(b.traffic_layer)
  const traffic_auto = b.traffic_auto === undefined ? 'off' : str(b.traffic_auto)
  const search_provider = b.search_provider === undefined ? 'photon' : str(b.search_provider)
  if (!['photon', 'tomtom'].includes(search_provider)) return { error: 'Penyedia pencarian tidak valid' }
  const mapbox_token = str(b.mapbox_token)
  const mapbox_style = b.mapbox_style === undefined || str(b.mapbox_style) === '' ? 'mapbox/streets-v12' : str(b.mapbox_style)

  if (!['on', 'off'].includes(traffic_layer)) return { error: 'Pengaturan lapisan lalu lintas tidak valid' }
  if (!['on', 'off'].includes(traffic_auto)) return { error: 'Pengaturan status otomatis tidak valid' }
  if (!['leaflet', 'google'].includes(map_provider)) return { error: 'Provider peta tidak valid' }
  if (!['local', 'raster', 'mapbox'].includes(basemap)) return { error: 'Sumber peta tidak valid' }
  // Token Mapbox ikut terkirim ke browser pengunjung, jadi hanya token PUBLIK (pk.) yang boleh; token rahasia (sk.) ditolak.
  if (mapbox_token.startsWith('sk.')) return { error: 'Itu token rahasia Mapbox (sk.). Pakai token publik yang diawali pk.' }
  if (mapbox_token && !/^pk\.[A-Za-z0-9_-]{10,400}\.[A-Za-z0-9_-]{10,100}$/.test(mapbox_token)) return { error: 'Format token Mapbox tidak valid (harus token publik berawalan pk.)' }
  if (!/^[A-Za-z0-9_-]{1,60}\/[A-Za-z0-9_.-]{1,80}$/.test(mapbox_style)) return { error: 'Gaya Mapbox harus berbentuk pengguna/gaya, mis. mapbox/streets-v12' }
  if (basemap === 'mapbox' && !mapbox_token) return { error: 'Isi token Mapbox untuk memakai peta Mapbox' }
  if (google_maps_key && !/^[A-Za-z0-9_-]{10,200}$/.test(google_maps_key)) return { error: 'Format API key Google tidak valid' }
  if (map_provider === 'google' && !google_maps_key) return { error: 'Isi API key Google Maps untuk memakai Google' }
  if (!/^https:\/\/\S+$/.test(tile_url) || tile_url.length > 300 || !/\{z\}/.test(tile_url) || !/\{x\}/.test(tile_url) || !/\{y\}/.test(tile_url))
    return { error: 'Tile URL harus diawali https:// dan memuat {z}, {x}, {y}' }
  if (!inRange(center_lat, center_lng)) return { error: 'Koordinat pusat peta tidak valid' }
  if (!Number.isInteger(zoom) || zoom < 5 || zoom > 18) return { error: 'Zoom harus 5–18' }

  return { value: { map_provider, basemap, google_maps_key, tile_url, center_lat, center_lng, zoom, traffic_layer, traffic_auto, search_provider, mapbox_token, mapbox_style } }
}
