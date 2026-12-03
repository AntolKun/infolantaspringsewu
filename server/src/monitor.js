import { statfsSync, statSync } from 'node:fs'

// Pemantauan kesehatan layanan. Dijalankan di dalam server ini, jadi bila SELURUH server mati, pemantau ini ikut mati:
// untuk itu pakai pemantau eksternal (mis. UptimeRobot) yang memanggil GET /api/health. Di sini, jeda tanpa data dianggap tidak aktif.
// ponytail: tidak ada notifikasi otomatis (email/Telegram); tambahkan bila perlu dipantau tanpa membuka panel.

export const RANK = { ok: 0, warn: 1, down: 2 }
export const worst = (statuses) => statuses.reduce((w, s) => (RANK[s] > RANK[w] ? s : w), 'ok')

/**
 * Uptime (0–1) dalam jendela `windowMs`. Pemeriksaan yang seharusnya terjadi dihitung dari waktu pantau pertama,
 * sehingga jeda tanpa data (server mati) ikut mengurangi uptime.
 */
export function uptimeRatio(upCount, firstAt, now, windowMs, everyMin) {
  if (!firstAt) return null
  const start = Math.max(now - windowMs, new Date(firstAt).getTime())
  const expected = Math.max(1, Math.ceil((now - start) / 60_000 / everyMin))
  return Math.min(1, upCount / expected)
}

const BUCKET_MS = 15 * 60_000
const BUCKETS = 96 // 24 jam

export function createMonitor({ pool, backups, valhallaUrl, photonUrl, tilesFile, diskPath }) {
  const timed = async (fn) => {
    const t = Date.now()
    try {
      const r = (await fn()) ?? {}
      return { status: 'ok', detail: '', ...r, ms: Date.now() - t }
    } catch (e) {
      return { status: 'down', detail: e.message, ms: Date.now() - t }
    }
  }

  const fetchOk = async (url, ms) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'Satlantas-Lampung-Monitor/0.1' } })
    if (!r.ok) throw new Error(`Menjawab HTTP ${r.status}`)
    return r
  }

  // every = tiap berapa menit diperiksa
  const CHECKS = {
    api: { label: 'API & aplikasi', every: 1, run: async () => ({ detail: `Berjalan ${Math.round(process.uptime() / 60)} menit sejak dimulai` }) },
    db: { label: 'Database', every: 1, run: async () => { await pool.query('SELECT 1') } },
    routing: {
      label: 'Routing (Valhalla)', every: 1,
      run: async () => ({ detail: `Versi ${(await (await fetchOk(`${valhallaUrl}/status`, 3000)).json()).version ?? '?'}` }),
    },
    search: {
      label: 'Pencarian tempat (Photon)', every: 10, // jarang, supaya tidak membebani layanan publik
      run: async () => { await fetchOk(`${photonUrl}/api/?q=Lampung&limit=1`, 6000) },
    },
    tiles: {
      label: 'Peta lokal', every: 1,
      run: async () => {
        const mb = statSync(tilesFile).size / 1048576
        return mb < 1 ? { status: 'warn', detail: `File peta hanya ${mb.toFixed(1)} MB` } : { detail: `${Math.round(mb)} MB` }
      },
    },
    disk: {
      label: 'Ruang disk', every: 5,
      run: async () => {
        const s = statfsSync(diskPath)
        const free = s.bavail * s.bsize
        const pct = (free / (s.blocks * s.bsize)) * 100
        const gb = (free / 1073741824).toFixed(1)
        const detail = `${gb} GB kosong (${pct.toFixed(0)}%)`
        if (free < 1073741824) return { status: 'down', detail: `Hampir penuh: ${detail}` }
        if (free < 5 * 1073741824 || pct < 10) return { status: 'warn', detail: `Menipis: ${detail}` }
        return { detail }
      },
    },
    backup: {
      label: 'Backup', every: 1, // hanya membaca daftar berkas, murah
      run: async () => {
        const last = backups.list().find((b) => b.kind !== 'sebelum-pulih')
        // server baru menyala: backup otomatis pertama baru dibuat beberapa saat lagi
        if (!last) return process.uptime() < 600 ? { status: 'warn', detail: 'Belum ada backup (otomatis dibuat sebentar lagi)' } : { status: 'down', detail: 'Belum ada backup' }
        const h = (Date.now() - new Date(last.at).getTime()) / 3600_000
        const detail = `Terakhir ${h < 1 ? 'kurang dari 1' : Math.round(h)} jam lalu`
        if (h > 72) return { status: 'down', detail }
        if (h > 26) return { status: 'warn', detail }
        return { detail }
      },
    },
  }

  let tickNo = 0

  async function tick() {
    const due = Object.entries(CHECKS).filter(([, c]) => tickNo % c.every === 0)
    tickNo++
    const rows = await Promise.all(due.map(async ([id, c]) => ({ id, ...(await timed(c.run)) })))
    await pool.query(
      'INSERT INTO checks (component, status, ms, detail) SELECT * FROM unnest($1::text[], $2::text[], $3::int[], $4::text[])',
      [rows.map((r) => r.id), rows.map((r) => r.status), rows.map((r) => r.ms), rows.map((r) => r.detail.slice(0, 200))],
    )
    if (tickNo % 60 === 0) await pool.query("DELETE FROM checks WHERE at < now() - interval '14 days'")
  }

  function start(log = console) {
    const safe = () => tick().catch((e) => log.error('Pemantauan gagal mencatat:', e.message))
    setTimeout(safe, 5_000)
    return setInterval(safe, 60_000)
  }

  async function summary() {
    const now = Date.now()
    const ids = Object.keys(CHECKS)
    const latest = (await pool.query('SELECT DISTINCT ON (component) component, status, ms, detail, at FROM checks ORDER BY component, at DESC')).rows
    const stats = (await pool.query(`
      SELECT component, min(at) AS first,
        count(*) FILTER (WHERE at > now() - interval '24 hours' AND status <> 'down')::int AS up24,
        count(*) FILTER (WHERE at > now() - interval '7 days' AND status <> 'down')::int AS up7
      FROM checks GROUP BY component`)).rows
    const buckets = (await pool.query(`
      SELECT component, floor(extract(epoch FROM at) / ${BUCKET_MS / 1000})::bigint AS b,
        bool_or(status = 'down') AS down, bool_or(status = 'warn') AS warn
      FROM checks WHERE at > now() - interval '24 hours' GROUP BY 1, 2`)).rows

    const nowBucket = Math.floor(now / BUCKET_MS)
    const components = ids.map((id) => {
      const c = CHECKS[id]
      const l = latest.find((x) => x.component === id)
      const s = stats.find((x) => x.component === id)
      const stale = !l || now - new Date(l.at).getTime() > (c.every * 3 + 2) * 60_000 // pemantauan terhenti
      const strip = Array.from({ length: BUCKETS }, (_, i) => {
        const b = buckets.find((x) => x.component === id && Number(x.b) === nowBucket - (BUCKETS - 1 - i))
        return !b ? 'none' : b.down ? 'down' : b.warn ? 'warn' : 'ok'
      })
      return {
        id, label: c.label, every: c.every,
        status: stale ? 'down' : l.status,
        detail: stale ? (l ? 'Tidak ada data terbaru (pemantauan terhenti?)' : 'Belum ada data') : l.detail,
        ms: l?.ms ?? null,
        at: l?.at ?? null,
        uptime24: s ? uptimeRatio(s.up24, s.first, now, 24 * 3600_000, c.every) : null,
        uptime7: s ? uptimeRatio(s.up7, s.first, now, 7 * 24 * 3600_000, c.every) : null,
        strip,
      }
    })
    return { now: new Date(now).toISOString(), overall: worst(components.map((c) => c.status)), components }
  }

  return { start, tick, summary }
}
