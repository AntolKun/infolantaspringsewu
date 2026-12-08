// Lapisan lalu lintas (tile aliran TomTom) lewat server kita: key TomTom hanya ada di server,
// tile disimpan di memori beberapa menit supaya banyak pengguna berbagi satu pengambilan ke TomTom,
// dan setiap pengambilan dihitung (per hari) dengan pagar supaya kuota tidak jebol.
const TTL_MS = 3 * 60 * 1000 // warna lalu lintas jarang berubah dalam hitungan menit
const MAX_ENTRIES = 3000 // ±3 MB; tile berwarna biasanya 1–5 KB
const PAUSE_MS = 15 * 60 * 1000 // jeda bila TomTom membalas 429 (kuota/laju terlampaui)
export const MIN_Z = 9 // di bawah ini hanya tampak peta provinsi; tidak berguna dan boros
export const MAX_Z = 16
// Lampung beserta sedikit tepinya [selatan, barat, utara, timur]. Di luar ini tidak ditarik dari TomTom.
export const BOUNDS = { south: -6.3, west: 103.4, north: -3.5, east: 106.2 }

export class TileLimit extends Error {
  constructor(message, retryAfterSec) {
    super(message)
    this.retryAfterSec = retryAfterSec
  }
}

const tileLng = (x, z) => (x / 2 ** z) * 360 - 180
const tileLat = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

/** Memeriksa bentuk koordinat tile. Mengembalikan {z,x,y} bilangan bulat, atau null bila bukan tile yang sah. */
export function parseTile(z, x, y) {
  const [Z, X, Y] = [z, x, y].map((v) => (/^\d{1,8}$/.test(String(v)) ? Number(v) : NaN))
  if (!Number.isInteger(Z) || Z > 22) return null
  const max = 2 ** Z
  if (!(X < max) || !(Y < max)) return null
  return { z: Z, x: X, y: Y }
}

/** Apakah tile ini layak ditarik dari TomTom: zoom 9–16 dan beririsan dengan Lampung. Selain itu cukup dijawab tile kosong. */
export function inCoverage({ z, x, y }) {
  if (z < MIN_Z || z > MAX_Z) return false
  const west = tileLng(x, z), east = tileLng(x + 1, z), north = tileLat(y, z), south = tileLat(y + 1, z)
  return !(east < BOUNDS.west || west > BOUNDS.east || north < BOUNDS.south || south > BOUNDS.north)
}

const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10)

/**
 * persist(day, delta): menyimpan penambahan hitungan ke database (opsional, dikelompokkan agar tidak menulis tiap tile).
 * initialToday: hitungan hari ini yang sudah tersimpan (supaya restart tidak mengosongkan pagar).
 */
export function createTrafficTiles({
  key, fetchImpl = fetch, now = Date.now, ttlMs = TTL_MS, dailyCap = 40000, persist = null, initialToday = 0,
} = {}) {
  const cache = new Map() // "z/x/y" -> { buf, at }
  const inflight = new Map() // "z/x/y" -> Promise<Buffer>
  const usage = { day: dayOf(now()), today: initialToday, pausedUntil: 0, pending: 0, flushTimer: null }

  const rollDay = () => {
    const d = dayOf(now())
    if (usage.day !== d) { usage.day = d; usage.today = 0 }
  }
  const flush = async () => {
    usage.flushTimer = null
    const delta = usage.pending
    if (!delta || !persist) return
    usage.pending = 0
    try { await persist(usage.day, delta) } catch { usage.pending += delta }
  }
  const count = () => {
    rollDay()
    usage.today++
    usage.pending++
    if (persist && !usage.flushTimer) {
      usage.flushTimer = setTimeout(flush, 5000)
      usage.flushTimer.unref?.()
    }
  }

  async function get({ z, x, y }) {
    const id = `${z}/${x}/${y}`
    const hit = cache.get(id)
    if (hit && now() - hit.at < ttlMs) return hit.buf // dari cache: tidak memakai kuota, dan tetap jalan saat dijeda
    if (inflight.has(id)) return inflight.get(id)

    rollDay()
    if (now() < usage.pausedUntil) throw new TileLimit('Lalu lintas dijeda sementara', Math.ceil((usage.pausedUntil - now()) / 1000))
    if (usage.today >= dailyCap) throw new TileLimit('Batas harian tile tercapai', 3600)

    const p = (async () => {
      const url = `https://api.tomtom.com/traffic/map/4/tile/flow/relative/${id}.png?tileSize=256&key=${encodeURIComponent(key)}`
      count()
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) })
      if (res.status === 429) {
        usage.pausedUntil = now() + PAUSE_MS
        throw new TileLimit('TomTom membatasi permintaan', Math.ceil(PAUSE_MS / 1000))
      }
      if (!res.ok) throw new Error(`TomTom ${res.status}`) // jangan sertakan URL: berisi key
      const buf = Buffer.from(await res.arrayBuffer())
      cache.set(id, { buf, at: now() })
      if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value) // buang yang tertua
      return buf
    })().finally(() => inflight.delete(id))
    inflight.set(id, p)
    return p
  }

  return {
    get,
    size: () => cache.size,
    flush,
    stats: () => {
      rollDay()
      return { today: usage.today, dailyCap, pausedUntil: usage.pausedUntil > now() ? new Date(usage.pausedUntil).toISOString() : null }
    },
  }
}
