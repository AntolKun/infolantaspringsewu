// Lapisan lalu lintas (tile aliran TomTom) lewat server kita: key TomTom hanya ada di server,
// dan tile disimpan sebentar di memori supaya banyak pengguna berbagi satu pengambilan ke TomTom.
const TTL_MS = 60 * 1000 // data aliran TomTom diperbarui tiap menit
const MAX_ENTRIES = 3000 // ±3 MB; tile berwarna biasanya 1–5 KB
const MIN_Z = 6
const MAX_Z = 18

/** Memeriksa koordinat tile. Mengembalikan {z,x,y} bilangan bulat, atau null bila tidak valid. */
export function parseTile(z, x, y) {
  const [Z, X, Y] = [z, x, y].map((v) => (/^\d{1,8}$/.test(String(v)) ? Number(v) : NaN))
  if (!Number.isInteger(Z) || Z < MIN_Z || Z > MAX_Z) return null
  const max = 2 ** Z
  if (!(X < max) || !(Y < max)) return null
  return { z: Z, x: X, y: Y }
}

export function createTrafficTiles({ key, fetchImpl = fetch, now = Date.now, ttlMs = TTL_MS } = {}) {
  const cache = new Map() // "z/x/y" -> { buf, at }
  const inflight = new Map() // "z/x/y" -> Promise<Buffer>

  async function get({ z, x, y }) {
    const id = `${z}/${x}/${y}`
    const hit = cache.get(id)
    if (hit && now() - hit.at < ttlMs) return hit.buf
    if (inflight.has(id)) return inflight.get(id)

    const p = (async () => {
      const url = `https://api.tomtom.com/traffic/map/4/tile/flow/relative/${id}.png?tileSize=256&key=${encodeURIComponent(key)}`
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) throw new Error(`TomTom ${res.status}`) // jangan sertakan URL: berisi key
      const buf = Buffer.from(await res.arrayBuffer())
      cache.set(id, { buf, at: now() })
      if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value) // buang yang tertua
      return buf
    })().finally(() => inflight.delete(id))
    inflight.set(id, p)
    return p
  }

  return { get, size: () => cache.size }
}
