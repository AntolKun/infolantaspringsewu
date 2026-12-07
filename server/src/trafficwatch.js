// Pemantau lalu lintas otomatis: menarik kecepatan TomTom di beberapa titik tiap koridor, lalu mengisi status otomatis.
// Jalur alternatif hanya ditarik saat koridornya tidak lancar (itulah saat datanya dibutuhkan), supaya kuota hemat.
import { classify, summarize, samplePoints } from './status.js'

const BASE_MS = Number(process.env.TRAFFIC_POLL_MIN || 10) * 60 * 1000
const DAILY_CAP = Number(process.env.TRAFFIC_DAILY_CAP || 2400) // panggilan TomTom per hari; jeda diperpanjang otomatis agar tidak melewatinya
const ZOOM = 16 // cukup rinci untuk jalan kecil

export function createTrafficWatch({ pool, key, fetchImpl = fetch, log = console }) {
  const stats = { lastRun: null, lastCalls: 0, today: 0, day: '', lastError: '', nextInMs: BASE_MS }
  let timer = null
  let running = false

  const countCall = () => {
    const day = new Date().toISOString().slice(0, 10)
    if (stats.day !== day) { stats.day = day; stats.today = 0 }
    stats.today++
  }

  // Satu titik → { key, current, free, confidence, closed } atau null (tidak ada ruas jalan / data).
  async function flowAt([lat, lng]) {
    const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/${ZOOM}/json?point=${lat},${lng}&unit=KMPH&key=${encodeURIComponent(key)}`
    countCall()
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(10000) })
    if (res.status === 400 || res.status === 404) return null // tidak ada ruas jalan di titik itu
    if (!res.ok) throw new Error(`TomTom ${res.status}`) // jangan sertakan URL: berisi key
    const f = (await res.json()).flowSegmentData
    const c = f.coordinates?.coordinate ?? []
    return {
      key: `${c[0]?.latitude},${c[0]?.longitude},${c.length}`,
      current: f.currentSpeed, free: f.freeFlowSpeed, confidence: f.confidence, closed: !!f.roadClosure,
    }
  }

  async function measure(geometry) {
    const pts = await Promise.all(samplePoints(geometry).map(flowAt))
    return summarize(pts)
  }

  async function update(table, id, prev, result) {
    if (!result) return prev?.auto_status ?? null // tanpa data baru, auto_at dibiarkan sehingga lama-lama dianggap basi
    const status = result.closed ? 'tutup' : classify(result.ratio, prev?.auto_status ?? null)
    await pool.query(`UPDATE ${table} SET auto_status=$2, auto_ratio=$3, auto_at=now() WHERE id=$1`, [id, status, result.ratio])
    return status
  }

  async function runOnce() {
    if (running) return
    running = true
    const before = stats.today
    try {
      const { rows: s } = await pool.query("SELECT value FROM settings WHERE key = 'traffic_auto'")
      if (s[0]?.value !== 'on') return
      const { rows: corridors } = await pool.query(
        `SELECT id, geometry, status, status_until, auto_status FROM corridors WHERE active`)
      for (const c of corridors) {
        const status = await update('corridors', c.id, c, await measure(c.geometry))
        const manualBad = c.status !== 'lancar' && (!c.status_until || new Date(c.status_until) > new Date())
        if ((status && status !== 'lancar') || manualBad) {
          const { rows: alts } = await pool.query('SELECT id, geometry, auto_status FROM alt_routes WHERE corridor_id = $1 AND active', [c.id])
          for (const a of alts) await update('alt_routes', a.id, a, await measure(a.geometry))
        }
      }
      stats.lastError = ''
    } catch (e) {
      stats.lastError = e.message
      log.error('pemantau lalu lintas:', e.message)
    } finally {
      stats.lastRun = new Date().toISOString()
      stats.lastCalls = stats.today - before
      // makin banyak panggilan per putaran, makin jarang: pemakaian per hari tidak melewati DAILY_CAP
      stats.nextInMs = Math.max(BASE_MS, Math.ceil((stats.lastCalls * 86400000) / DAILY_CAP))
      running = false
    }
  }

  function start() {
    const loop = async () => {
      await runOnce()
      timer = setTimeout(loop, stats.nextInMs)
    }
    timer = setTimeout(loop, 15_000) // beri waktu server siap
    timer.unref?.()
  }

  return { runOnce, start, stop: () => clearTimeout(timer), stats: () => ({ ...stats, dailyCap: DAILY_CAP }) }
}
