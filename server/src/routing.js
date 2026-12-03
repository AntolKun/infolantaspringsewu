// Penghubung ke Valhalla. Aplikasi tidak bicara langsung ke Valhalla supaya mesin rute mudah diganti/dipindah.
const BASE = process.env.VALHALLA_URL ?? 'http://localhost:8002'

/** Dekode polyline Valhalla (presisi 6) menjadi [[lat, lng], ...]. */
export function decodePolyline(str, precision = 6) {
  const f = 10 ** precision
  const out = []
  let i = 0, lat = 0, lng = 0
  while (i < str.length) {
    for (let axis = 0; axis < 2; axis++) {
      let shift = 0, result = 0, b
      do {
        b = str.charCodeAt(i++) - 63
        result |= (b & 0x1f) << shift
        shift += 5
      } while (b >= 0x20)
      const delta = result & 1 ? ~(result >> 1) : result >> 1
      if (axis === 0) lat += delta
      else lng += delta
    }
    out.push([lat / f, lng / f])
  }
  return out
}

// Valhalla tidak punya bahasa Indonesia (id-ID jatuh ke Inggris), jadi kalimat dibuat sendiri dari data manuver.
const ARAH = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut']
const arah = (derajat) => ARAH[Math.round((derajat ?? 0) / 45) % 8]

/** Teks instruksi berbahasa Indonesia untuk satu manuver Valhalla. */
export function instruksi(m) {
  const jalan = m.street_names?.[0] ?? m.begin_street_names?.[0] ?? ''
  const ke = jalan ? ` ke ${jalan}` : ''
  const di = jalan ? ` di ${jalan}` : ''
  switch (m.type) {
    case 1: case 2: case 3: return `Mulai berkendara ke arah ${arah(m.bearing_after)}${di}`
    case 4: return 'Anda telah tiba di tujuan'
    case 5: return 'Anda telah tiba. Tujuan ada di sebelah kanan'
    case 6: return 'Anda telah tiba. Tujuan ada di sebelah kiri'
    case 7: return `Lanjutkan${ke}`
    case 8: return `Lurus terus${di}`
    case 9: return `Serong ke kanan${ke}`
    case 10: return `Belok kanan${ke}`
    case 11: return `Belok tajam ke kanan${ke}`
    case 12: return 'Putar balik'
    case 13: return 'Putar balik'
    case 14: return `Belok tajam ke kiri${ke}`
    case 15: return `Belok kiri${ke}`
    case 16: return `Serong ke kiri${ke}`
    case 17: return `Ambil jalur masuk lurus${ke}`
    case 18: return `Ambil jalur masuk di sebelah kanan${ke}`
    case 19: return `Ambil jalur masuk di sebelah kiri${ke}`
    case 20: return `Ambil jalan keluar di sebelah kanan${ke}`
    case 21: return `Ambil jalan keluar di sebelah kiri${ke}`
    case 22: return `Tetap lurus${di}`
    case 23: return `Tetap di jalur kanan${di}`
    case 24: return `Tetap di jalur kiri${di}`
    case 25: return `Bergabung${ke}`
    case 26: return `Masuk bundaran, ambil jalan keluar ke-${m.roundabout_exit_count ?? 1}`
    case 27: return `Keluar dari bundaran${ke}`
    case 28: return `Naik kapal feri${jalan ? ` ${jalan}` : ''}`
    case 29: return 'Turun dari kapal feri'
    case 36: return `Bergabung di sebelah kanan${ke}`
    case 37: return `Bergabung di sebelah kiri${ke}`
    default: return `Lanjutkan${di}`
  }
}

// Singkatan nama jalan yang salah dibaca oleh suara (mis. "Kh." dibaca "ka ha").
const SINGKATAN = [
  [/\bKh\.?(?=\s)/g, 'Kiai Haji'], [/\bJend\.?(?=\s)/g, 'Jenderal'], [/\bDr\.?(?=\s)/g, 'Dokter'],
  [/\bIr\.?(?=\s)/g, 'Insinyur'], [/\bHj\.?(?=\s)/g, 'Hajjah'], [/\bH\.(?=\s)/g, 'Haji'],
  [/\bJl\.?(?=\s)/g, 'Jalan'], [/\bJln\.?(?=\s)/g, 'Jalan'], [/\bLetjen\.?(?=\s)/g, 'Letnan Jenderal'],
]

/** Versi instruksi untuk diucapkan: singkatan diperluas. */
export const ucapan = (teks) => SINGKATAN.reduce((t, [re, ganti]) => t.replace(re, ganti), teks)

/** Buang langkah "tetap di jalur" yang pendek (<100 m): bila semuanya diumumkan, suara saling bertumpuk. */
export const rapikan = (steps) =>
  steps.filter((s, i) => i === 0 || i === steps.length - 1 || !([22, 23, 24].includes(s.type) && s.distance < 100))

export class RouteError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

// Memanggil Valhalla (/route atau /trace_route) dan mengubah hasilnya ke bentuk yang dipakai aplikasi.
async function callValhalla(path, body) {
  let res
  try {
    res = await fetch(`${BASE}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ costing: 'auto', directions_options: { units: 'kilometers' }, ...body }),
    })
  } catch {
    throw new RouteError('Layanan rute tidak tersedia', 503)
  }

  const data = await res.json().catch(() => ({}))
  // 400-an dari Valhalla = titik tidak dekat jalan / tidak ada jalur yang menghubungkan
  if (res.status === 400) throw new RouteError('Rute tidak ditemukan. Pastikan titik awal dan tujuan dekat jalan.', 404)
  if (!res.ok || !data.trip) throw new RouteError('Layanan rute tidak tersedia', 503)

  const leg = data.trip.legs[0]
  return {
    distance: Math.round(data.trip.summary.length * 1000), // meter
    duration: Math.round(data.trip.summary.time), // detik
    geometry: decodePolyline(leg.shape),
    steps: rapikan(
      leg.maneuvers.map((m) => ({
        type: m.type,
        text: instruksi(m),
        say: ucapan(instruksi(m)),
        street: m.street_names?.[0] ?? '',
        distance: Math.round(m.length * 1000),
        start: m.begin_shape_index, // indeks titik di geometry tempat langkah ini dimulai
      })),
    ),
  }
}

export const route = (from, to) =>
  callValhalla('route', { locations: [{ lat: from.lat, lon: from.lng }, { lat: to.lat, lon: to.lng }] })

const R = 6371000
const rad = (d) => (d * Math.PI) / 180
/** Jarak (m) antara dua titik [lat, lng]. */
export function jarak(a, b) {
  const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Gabungkan potongan garis menjadi satu; titik yang sama di sambungan (≤ 2 m) hanya dipakai sekali. */
export function sambung(...parts) {
  const out = []
  for (const part of parts) for (const p of part) if (!out.length || jarak(out[out.length - 1], p) > 2) out.push(p)
  return out
}

const NEAR = 30 // m: sedekat ini ke ujung jalur dianggap sudah berada di ujung itu
const MAX_SHAPE = 4000

/**
 * Rute dari `from` ke `to` yang melewati garis `along` ([[lat, lng], ...], mis. jalur alternatif gambar admin).
 * Jalur lengkap disusun dari: posisi → awal garis → garis → tujuan, lalu dicocokkan ke jalan oleh Valhalla
 * (trace_route) agar rutenya persis mengikuti garis itu, lengkap dengan instruksi belokannya.
 */
export async function routeAlong(from, to, along) {
  const start = along[0]
  const end = along[along.length - 1]
  const head = jarak([from.lat, from.lng], start) > NEAR ? (await route(from, { lat: start[0], lng: start[1] })).geometry : []
  const tail = jarak(end, [to.lat, to.lng]) > NEAR ? (await route({ lat: end[0], lng: end[1] }, to)).geometry : []
  let shape = sambung([[from.lat, from.lng]], head, along, tail, [[to.lat, to.lng]])
  if (shape.length > MAX_SHAPE) { // jaga ukuran permintaan: ambil tiap titik ke-k (jalur tetap utuh karena berasal dari jalan)
    const k = Math.ceil(shape.length / MAX_SHAPE)
    shape = shape.filter((_, i) => i % k === 0 || i === shape.length - 1)
  }
  return callValhalla('trace_route', { shape: shape.map(([lat, lon]) => ({ lat, lon })), shape_match: 'map_snap' })
}
export const VALHALLA_URL = BASE
