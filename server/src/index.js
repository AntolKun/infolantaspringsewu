import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync, unlinkSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { pool, migrate } from './db.js'
import { parseMarker, parseCategory, parseSettings, parseRoute, parseCorridor, parseAlt, parseStatus } from './validate.js'
import { route, routeAlong, RouteError, VALHALLA_URL } from './routing.js'
import { searchPlaces, missKey, PHOTON_URL } from './search.js'
import { createBackupService, startBackupSchedule, BackupError } from './backup.js'
import { createMonitor } from './monitor.js'
import { clientIp } from './net.js'
import { parseTile, inCoverage, createTrafficTiles, TileLimit } from './traffic.js'
import { effective } from './status.js'
import { createTrafficWatch } from './trafficwatch.js'
import { currentUser, startSession, endSession, ensureAdmin, hashPassword, verifyPassword } from './auth.js'

const UPLOADS = new URL('../uploads/', import.meta.url)
mkdirSync(UPLOADS, { recursive: true })

const backups = createBackupService({
  pool,
  uploadsDir: fileURLToPath(UPLOADS),
  backupDir: fileURLToPath(new URL('../backups/', import.meta.url)),
  afterRestore: migrate, // isi ulang pengaturan bawaan yang belum ada di backup lama
})
const monitor = createMonitor({
  pool,
  backups,
  valhallaUrl: VALHALLA_URL,
  photonUrl: PHOTON_URL,
  tilesFile: fileURLToPath(new URL('../../tiles/lampung.pmtiles', import.meta.url)),
  diskPath: fileURLToPath(UPLOADS),
})

const IMG_EXT ={ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const MAX_IMG = 5 * 1024 * 1024

const app = new Hono()
app.use('/uploads/*', serveStatic({ root: './' }))
// Peta lokal (PMTiles). Hanya satu file ini yang dibuka, bukan seluruh folder tiles/.
app.use('/tiles/lampung.pmtiles', serveStatic({ path: '../tiles/lampung.pmtiles' }))

// Data publik yang jarang berubah: pengunjung boleh memakai salinan hingga 15 detik (meringankan server dan bandwidth saat ramai).
// Admin yang login tidak pernah memakai cache supaya perubahannya langsung terlihat.
const CACHEABLE = new Set(['/api/markers', '/api/corridors', '/api/categories', '/api/settings'])
app.use('/api/*', async (c, next) => {
  await next()
  if (c.req.method !== 'GET' || !CACHEABLE.has(c.req.path) || c.res.status !== 200) return
  const admin = !!(await currentUser(c))
  c.res.headers.set('Cache-Control', admin ? 'private, no-store' : 'public, max-age=15, stale-while-revalidate=30')
  c.res.headers.append('Vary', 'Cookie')
})

// Baca (GET) terbuka untuk aplikasi user nanti; semua perubahan wajib login.
app.use('/api/*', async (c, next) => {
  if (c.req.method === 'GET' || c.req.path === '/api/login' || c.req.path === '/api/route') return next()
  if (!(await currentUser(c))) return c.json({ error: 'Silakan login terlebih dahulu' }, 401)
  return next()
})

// --- Auth ---
// ponytail: pembatas percobaan login di memori (hilang saat restart, per proses); pindah ke DB/Redis bila multi-server
const fails = new Map()
const MAX_FAILS = 5
const LOCK_MS = 15 * 60 * 1000

app.post('/api/login', async (c) => {
  const b = await c.req.json().catch(() => ({}))
  const username = String(b.username ?? '').trim().toLowerCase()
  const f = fails.get(username)
  if (f && f.n >= MAX_FAILS && Date.now() < f.until)
    return c.json({ error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' }, 429)

  const { rows } = await pool.query('SELECT * FROM users WHERE username = $1', [username])
  const u = rows[0]
  if (!u || typeof b.password !== 'string' || !verifyPassword(b.password, u.password_hash)) {
    fails.set(username, { n: (f && Date.now() < f.until ? f.n : 0) + 1, until: Date.now() + LOCK_MS })
    return c.json({ error: 'Username atau password salah' }, 401)
  }
  fails.delete(username)
  await startSession(c, u.id)
  return c.json({ id: u.id, username: u.username, name: u.name })
})

app.post('/api/logout', (c) => { endSession(c); return c.json({ ok: true }) })

app.get('/api/me', async (c) => {
  const u = await currentUser(c)
  return u ? c.json(u) : c.json({ error: 'Belum login' }, 401)
})

app.put('/api/me/password', async (c) => {
  const u = await currentUser(c)
  const b = await c.req.json().catch(() => ({}))
  if (typeof b.next !== 'string' || b.next.length < 8) return c.json({ error: 'Password baru minimal 8 karakter' }, 400)
  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [u.id])
  if (typeof b.current !== 'string' || !verifyPassword(b.current, rows[0].password_hash))
    return c.json({ error: 'Password saat ini salah' }, 400)
  await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [u.id, hashPassword(b.next)])
  return c.json({ ok: true })
})

// --- Backup & pemantauan ---
// Semua khusus admin (backup memuat hash password akun), kecuali /api/health. GET terbuka secara umum, jadi dicek di sini.
const need = async (c) => ((await currentUser(c)) ? null : c.json({ error: 'Silakan login terlebih dahulu' }, 401))
const backupFail = (c, e) => {
  if (e instanceof BackupError) return c.json({ error: e.message }, e.status)
  throw e
}
const CONFIRM = 'PULIHKAN'
const MAX_RESTORE = 500 * 1024 * 1024

// Publik dan ringan, untuk pemantau eksternal (UptimeRobot dsb.). Tidak membocorkan detail apa pun.
app.get('/api/health', async (c) => {
  try {
    await pool.query('SELECT 1')
    return c.json({ ok: true })
  } catch {
    return c.json({ ok: false }, 503)
  }
})

app.get('/api/monitor', async (c) => (await need(c)) ?? c.json(await monitor.summary()))

app.get('/api/backups', async (c) => (await need(c)) ?? c.json(backups.list()))

app.post('/api/backups', async (c) => {
  try {
    return c.json(await backups.create('manual'), 201)
  } catch (e) {
    return backupFail(c, e)
  }
})

app.get('/api/backups/:name/download', async (c) => {
  const denied = await need(c)
  if (denied) return denied
  const p = backups.pathOf(c.req.param('name'))
  if (!p || !existsSync(p)) return c.json({ error: 'Backup tidak ditemukan' }, 404)
  return new Response(readFileSync(p), {
    headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${c.req.param('name')}"` },
  })
})

app.delete('/api/backups/:name', async (c) => {
  try {
    backups.remove(c.req.param('name'))
    return c.json({ ok: true })
  } catch (e) {
    return backupFail(c, e)
  }
})

// Memulihkan dari backup yang tersimpan di server.
app.post('/api/backups/restore', async (c) => {
  const b = await c.req.json().catch(() => ({}))
  if (b.confirm !== CONFIRM) return c.json({ error: `Ketik ${CONFIRM} untuk mengonfirmasi` }, 400)
  const p = backups.pathOf(String(b.name))
  if (!p || !existsSync(p)) return c.json({ error: 'Backup tidak ditemukan' }, 404)
  try {
    return c.json(await backups.restore(readFileSync(p)))
  } catch (e) {
    return backupFail(c, e)
  }
})

// Memulihkan dari file yang diunggah (pindah server / pemulihan darurat).
app.post('/api/backups/restore-upload', async (c) => {
  const body = await c.req.parseBody()
  if (body.confirm !== CONFIRM) return c.json({ error: `Ketik ${CONFIRM} untuk mengonfirmasi` }, 400)
  const f = body.file
  if (!(f instanceof File)) return c.json({ error: 'Pilih file backup (.zip)' }, 400)
  if (f.size > MAX_RESTORE) return c.json({ error: 'File terlalu besar (maks 500 MB)' }, 400)
  try {
    return c.json(await backups.restore(Buffer.from(await f.arrayBuffer())))
  } catch (e) {
    return backupFail(c, e)
  }
})

// --- Rute (publik, dipakai aplikasi user) ---
// ponytail: pembatas di memori per IP; di belakang proxy/CDN baca IP dari header X-Forwarded-For, dan pindah ke Redis bila multi-server
const routeHits = new Map()
const ROUTE_LIMIT = 30 // permintaan per menit per IP

app.post('/api/route', async (c) => {
  const ip = clientIp(c)
  const now = Date.now()
  const hits = (routeHits.get(ip) ?? []).filter((t) => now - t < 60_000)
  if (hits.length >= ROUTE_LIMIT) return c.json({ error: 'Terlalu banyak permintaan rute. Coba lagi sebentar lagi.' }, 429)
  routeHits.set(ip, [...hits, now])

  const { value, error } = parseRoute(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  try {
    return c.json(value.along ? await routeAlong(value.from, value.to, value.along) : await route(value.from, value.to))
  } catch (e) {
    if (e instanceof RouteError) return c.json({ error: e.message }, e.status)
    throw e
  }
})

// --- Pencarian tempat (publik): marker kita lebih dulu, lalu tempat dari Photon ---
const searchHits = new Map()
const SEARCH_LIMIT = 120 // permintaan per menit per IP (pengetikan memicu banyak permintaan)

app.get('/api/search', async (c) => {
  const ip = clientIp(c)
  const now = Date.now()
  const hits = (searchHits.get(ip) ?? []).filter((t) => now - t < 60_000)
  if (hits.length >= SEARCH_LIMIT) return c.json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar lagi.' }, 429)
  searchHits.set(ip, [...hits, now])

  const q = (c.req.query('q') ?? '').trim()
  if (q.length < 2 || q.length > 80) return c.json({ results: [], degraded: false })
  const lat = Number(c.req.query('lat'))
  const lng = Number(c.req.query('lng'))
  const near = Number.isFinite(lat) && Number.isFinite(lng) && c.req.query('lat') ? { lat, lng } : null

  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const markers = (
    await pool.query(
      `SELECT m.id, m.title, m.lat, m.lng, c.name AS category_name, c.icon, c.color
       FROM markers m JOIN categories c ON c.id = m.category_id
       WHERE m.active AND m.title ILIKE $1 ORDER BY m.title LIMIT 5`,
      [like],
    )
  ).rows.map((m) => ({
    source: 'marker', id: m.id, label: m.title, sub: m.category_name, lat: m.lat, lng: m.lng, kind: 'marker', icon: m.icon, color: m.color,
  }))

  let places = []
  let degraded = false
  try {
    places = await searchPlaces(q, near, {
      provider: (await refreshTraffic()).search,
      tomtomKey: TOMTOM_KEY,
      canUseTomTom: canUseTomTomSearch,
      onTomTomCall: countTomTomSearch,
    })
  } catch (e) {
    degraded = true // layanan tempat gagal: marker tetap ditampilkan
    console.error('pencarian tempat gagal:', e.message)
  }
  // Tidak ada hasil sama sekali (dan sumbernya sehat): catat supaya admin tahu apa yang dicari orang tapi tidak ada.
  const miss = missKey(q)
  if (miss && !degraded && !markers.length && !places.length) {
    // Pengetikan memicu awalan ("kat", "kate", ...): buang awalan yang baru saja tercatat dan sudah tergantikan oleh kata ini.
    await pool.query(`DELETE FROM search_misses WHERE $1 LIKE q || '%' AND q <> $1 AND last_at > now() - interval '2 minutes'`, [miss]).catch(() => {})
    await pool
      .query(
        `INSERT INTO search_misses (q) VALUES ($1)
         ON CONFLICT (q) DO UPDATE SET hits = search_misses.hits + 1, last_at = now()`,
        [miss],
      )
      .catch((e) => console.error('catat pencarian gagal:', e.message))
  }
  return c.json({ results: [...markers, ...places], degraded })
})

app.get('/api/search-misses', async (c) =>
  (await need(c)) ??
  c.json((await pool.query('SELECT q, hits, first_at, last_at FROM search_misses ORDER BY hits DESC, last_at DESC LIMIT 200')).rows),
)

app.delete('/api/search-misses', async (c) => {
  const denied = await need(c)
  if (denied) return denied
  const q = c.req.query('q')
  if (q) await pool.query('DELETE FROM search_misses WHERE q = $1', [q])
  else await pool.query('DELETE FROM search_misses')
  return c.json({ ok: true })
})

// --- Pengaturan ---
const getSettings = async () => {
  const s = Object.fromEntries((await pool.query('SELECT key, value FROM settings')).rows.map((r) => [r.key, r.value]))
  return {
    map_provider: s.map_provider, basemap: s.basemap, google_maps_key: s.google_maps_key, tile_url: s.tile_url,
    mapbox_token: s.mapbox_token ?? '', mapbox_style: s.mapbox_style || 'mapbox/streets-v12',
    center_lat: Number(s.center_lat), center_lng: Number(s.center_lng), zoom: Number(s.zoom),
    traffic_layer: s.traffic_layer === 'on' ? 'on' : 'off',
    traffic_auto: s.traffic_auto === 'on' ? 'on' : 'off',
    search_provider: s.search_provider === 'tomtom' ? 'tomtom' : 'photon',
    traffic_ready: !!TOMTOM_KEY, // server punya key TomTom (key-nya sendiri tidak pernah dikirim)
  }
}

// --- Lapisan lalu lintas (tile aliran TomTom, lewat server kita) ---
const TOMTOM_KEY = process.env.TOMTOM_KEY || ''
let trafficTiles = null // dibuat setelah migrasi (butuh tabel traffic_usage), lihat di bawah
const TILE_CAP = Number(process.env.TRAFFIC_TILE_DAILY_CAP || 40000) // tile TomTom per hari; di atas ini layer dijeda sampai besok
const startTrafficTiles = async () => {
  const today = new Date().toISOString().slice(0, 10)
  searchUsage.day = today
  searchUsage.today = (await pool.query("SELECT n FROM traffic_usage WHERE day = $1 AND kind = 'search'", [today])).rows[0]?.n ?? 0
  if (!TOMTOM_KEY) return
  const { rows } = await pool.query("SELECT n FROM traffic_usage WHERE day = $1 AND kind = 'tile'", [today])
  trafficTiles = createTrafficTiles({
    key: TOMTOM_KEY,
    dailyCap: TILE_CAP,
    initialToday: rows[0]?.n ?? 0,
    persist: (day, delta) => pool.query(
      "INSERT INTO traffic_usage (day, kind, n) VALUES ($1, 'tile', $2) ON CONFLICT (day, kind) DO UPDATE SET n = traffic_usage.n + $2", [day, delta]),
  })
}
const trafficWatch = TOMTOM_KEY ? createTrafficWatch({ pool, key: TOMTOM_KEY }) : null
let trafficOn = { at: 0, v: false, auto: false, search: 'photon' }
const refreshTraffic = async () => {
  if (Date.now() - trafficOn.at > 10_000) {
    const { rows } = await pool.query("SELECT key, value FROM settings WHERE key IN ('traffic_layer', 'traffic_auto', 'search_provider')")
    const s = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    trafficOn = { at: Date.now(), v: s.traffic_layer === 'on', auto: s.traffic_auto === 'on', search: s.search_provider === 'tomtom' ? 'tomtom' : 'photon' }
  }
  return trafficOn
}

// Pencarian TomTom: dihitung per hari (kind 'search'), pagar bawaan 1.500/hari supaya tidak berebut kuota non-tile dengan status otomatis.
const SEARCH_CAP = Number(process.env.TRAFFIC_SEARCH_DAILY_CAP || 1500)
const searchUsage = { day: '', today: 0, pending: 0, timer: null }
const searchDay = () => new Date().toISOString().slice(0, 10)
const searchRoll = () => { if (searchUsage.day !== searchDay()) { searchUsage.day = searchDay(); searchUsage.today = 0 } }
const canUseTomTomSearch = () => { searchRoll(); return searchUsage.today < SEARCH_CAP }
const countTomTomSearch = () => {
  searchRoll()
  searchUsage.today++
  searchUsage.pending++
  if (!searchUsage.timer) {
    searchUsage.timer = setTimeout(async () => {
      searchUsage.timer = null
      const delta = searchUsage.pending
      searchUsage.pending = 0
      await pool.query(
        "INSERT INTO traffic_usage (day, kind, n) VALUES ($1, 'search', $2) ON CONFLICT (day, kind) DO UPDATE SET n = traffic_usage.n + $2", [searchUsage.day, delta],
      ).catch(() => { searchUsage.pending += delta })
    }, 5000)
    searchUsage.timer.unref?.()
  }
}
const isTrafficOn = async () => (await refreshTraffic()).v
// Status otomatis hanya berlaku bila dinyalakan di admin DAN server punya key TomTom.
const isAutoOn = async () => !!TOMTOM_KEY && (await refreshTraffic()).auto

// Ringkasan pemantau untuk admin (butuh login).
app.get('/api/traffic-auto', async (c) =>
  (await need(c)) ?? c.json({ enabled: await isAutoOn(), ...(trafficWatch?.stats() ?? {}), tiles: trafficTiles?.stats() ?? null, search: { today: (searchRoll(), searchUsage.today), dailyCap: SEARCH_CAP } }))

// PNG transparan 1×1: jawaban untuk tile di luar Lampung/zoom yang tidak dipakai (bukan galat, jadi peta tidak menganggap layer rusak).
const BLANK_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64')

app.get('/api/traffic/:z/:x/:y', async (c) => {
  const t = parseTile(c.req.param('z'), c.req.param('x'), c.req.param('y').replace(/\.png$/, ''))
  if (!t) return c.body(null, 400)
  if (!trafficTiles || !(await isTrafficOn())) return c.body(null, 404)
  if (!inCoverage(t)) return c.body(BLANK_PNG, 200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' })
  try {
    const png = await trafficTiles.get(t)
    return c.body(png, 200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=180' })
  } catch (e) {
    if (e instanceof TileLimit) return c.body(null, 503, { 'Retry-After': String(e.retryAfterSec ?? 900) })
    console.error('traffic tile:', e.message)
    return c.body(null, 502)
  }
})

app.get('/api/settings', async (c) => c.json(await getSettings()))

app.put('/api/settings', async (c) => {
  const { value, error } = parseSettings(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  const wasAuto = (await pool.query("SELECT value FROM settings WHERE key = 'traffic_auto'")).rows[0]?.value === 'on'
  for (const [k, v] of Object.entries(value))
    await pool.query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2', [k, String(v)])
  trafficOn.at = 0 // pakai nilai baru segera
  if (value.traffic_auto === 'on' && !wasAuto) trafficWatch?.runOnce().catch(() => {}) // baru dinyalakan: langsung isi datanya
  return c.json(await getSettings())
})

// --- Kategori ---
app.get('/api/categories', async (c) =>
  c.json((await pool.query('SELECT * FROM categories ORDER BY id')).rows))

app.post('/api/categories', async (c) => {
  const { value: v, error } = parseCategory(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  try {
    const { rows } = await pool.query('INSERT INTO categories (name, color, icon) VALUES ($1,$2,$3) RETURNING *', [v.name, v.color, v.icon])
    return c.json(rows[0], 201)
  } catch (e) {
    if (e.code === '23505') return c.json({ error: 'Nama kategori sudah ada' }, 409)
    throw e
  }
})

app.put('/api/categories/:id', async (c) => {
  const { value: v, error } = parseCategory(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  try {
    const { rows } = await pool.query('UPDATE categories SET name=$2, color=$3, icon=$4 WHERE id=$1 RETURNING *',
      [c.req.param('id'), v.name, v.color, v.icon])
    return rows.length ? c.json(rows[0]) : c.json({ error: 'Kategori tidak ditemukan' }, 404)
  } catch (e) {
    if (e.code === '23505') return c.json({ error: 'Nama kategori sudah ada' }, 409)
    throw e
  }
})

app.delete('/api/categories/:id', async (c) => {
  const id = c.req.param('id')
  const n = (await pool.query('SELECT count(*)::int AS n FROM markers WHERE category_id = $1', [id])).rows[0].n
  if (n) return c.json({ error: `Kategori masih dipakai ${n} marker. Pindahkan atau hapus marker itu dulu.` }, 409)
  const { rowCount } = await pool.query('DELETE FROM categories WHERE id = $1', [id])
  return rowCount ? c.json({ ok: true }) : c.json({ error: 'Kategori tidak ditemukan' }, 404)
})

// --- Koridor (ruas rawan macet), jalur alternatif, dan status ---
// Status yang tampil ditentukan di status.js: manual yang masih berlaku > otomatis (TomTom) yang segar > belum dipantau.
// Manual yang lewat batas waktunya otomatis lepas supaya ruas tidak terus tertulis macet bila petugas lupa mengubahnya.
const CORRIDOR_SQL = `
  SELECT c.id, c.name, c.description, c.geometry, c.active,
    c.status, c.status_note, c.status_until, c.status_updated_at, c.status_updated_by,
    c.auto_status, c.auto_ratio, c.auto_at,
    COALESCE((SELECT json_agg(json_build_object('id', a.id, 'name', a.name, 'description', a.description, 'geometry', a.geometry, 'active', a.active,
                'status', a.status, 'status_note', a.status_note, 'status_until', a.status_until,
                'status_updated_at', a.status_updated_at, 'status_updated_by', a.status_updated_by,
                'auto_status', a.auto_status, 'auto_ratio', a.auto_ratio, 'auto_at', a.auto_at) ORDER BY a.id)
              FROM alt_routes a WHERE a.corridor_id = c.id AND (a.active OR $1)), '[]') AS alts
  FROM corridors c`

// Membuang kolom mentah otomatis dan menggantinya dengan status akhir + sumbernya.
function shape(row, autoOn) {
  const strip = ({ auto_status, auto_ratio, auto_at, ...r }) => r // eslint-disable-line no-unused-vars
  const view = (r) => ({ ...strip(r), ...effective(r, { autoOn }) })
  return { ...view(row), alts: row.alts.map(view) }
}

const getCorridor = async (id) => {
  const row = (await pool.query(`${CORRIDOR_SQL} WHERE c.id = $2`, [true, id])).rows[0]
  return row && shape(row, await isAutoOn())
}

// Publik hanya melihat koridor aktif beserta jalur alternatif aktif; admin melihat semuanya.
app.get('/api/corridors', async (c) => {
  const admin = !!(await currentUser(c))
  const [{ rows }, autoOn] = await Promise.all([pool.query(`${CORRIDOR_SQL} WHERE c.active OR $1 ORDER BY c.id`, [admin]), isAutoOn()])
  return c.json(rows.map((r) => shape(r, autoOn)))
})

app.post('/api/corridors', async (c) => {
  const { value: v, error } = parseCorridor(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  const { rows } = await pool.query(
    'INSERT INTO corridors (name, description, geometry, active) VALUES ($1, $2, $3, $4) RETURNING id',
    [v.name, v.description, JSON.stringify(v.geometry), v.active])
  return c.json(await getCorridor(rows[0].id), 201)
})

app.put('/api/corridors/:id', async (c) => {
  const { value: v, error } = parseCorridor(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  const { rowCount } = await pool.query(
    'UPDATE corridors SET name=$2, description=$3, geometry=$4, active=$5 WHERE id=$1',
    [c.req.param('id'), v.name, v.description, JSON.stringify(v.geometry), v.active])
  if (!rowCount) return c.json({ error: 'Koridor tidak ditemukan' }, 404)
  return c.json(await getCorridor(c.req.param('id')))
})

app.delete('/api/corridors/:id', async (c) => {
  const { rowCount } = await pool.query('DELETE FROM corridors WHERE id = $1', [c.req.param('id')])
  return rowCount ? c.json({ ok: true }) : c.json({ error: 'Koridor tidak ditemukan' }, 404)
})

app.put('/api/corridors/:id/status', async (c) => {
  const { value: v, error } = parseStatus(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  const who = (await currentUser(c))?.name ?? ''
  const { rowCount } = await pool.query(
    `UPDATE corridors SET status=$2, status_note=$3,
       status_until = CASE WHEN $4::int IS NULL THEN NULL ELSE now() + make_interval(hours => $4::int) END,
       status_updated_at=now(), status_updated_by=$5 WHERE id=$1`,
    [c.req.param('id'), v.status, v.note, v.hours, who])
  if (!rowCount) return c.json({ error: 'Koridor tidak ditemukan' }, 404)
  return c.json(await getCorridor(c.req.param('id')))
})

app.post('/api/corridors/:id/alts', async (c) => {
  const { value: v, error } = parseAlt(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  if (!(await pool.query('SELECT 1 FROM corridors WHERE id = $1', [c.req.param('id')])).rowCount)
    return c.json({ error: 'Koridor tidak ditemukan' }, 404)
  await pool.query(
    'INSERT INTO alt_routes (corridor_id, name, description, geometry, active) VALUES ($1, $2, $3, $4, $5)',
    [c.req.param('id'), v.name, v.description, JSON.stringify(v.geometry), v.active])
  return c.json(await getCorridor(c.req.param('id')), 201)
})

app.put('/api/alts/:id', async (c) => {
  const { value: v, error } = parseAlt(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  const { rows } = await pool.query(
    'UPDATE alt_routes SET name=$2, description=$3, geometry=$4, active=$5 WHERE id=$1 RETURNING corridor_id',
    [c.req.param('id'), v.name, v.description, JSON.stringify(v.geometry), v.active])
  if (!rows.length) return c.json({ error: 'Jalur alternatif tidak ditemukan' }, 404)
  return c.json(await getCorridor(rows[0].corridor_id))
})

// Status manual jalur alternatif (mis. petugas tahu jalur itu ikut padat atau ditutup).
app.put('/api/alts/:id/status', async (c) => {
  const { value: v, error } = parseStatus(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  const who = (await currentUser(c))?.name ?? ''
  const { rows } = await pool.query(
    `UPDATE alt_routes SET status=$2, status_note=$3,
       status_until = CASE WHEN $4::int IS NULL THEN NULL ELSE now() + make_interval(hours => $4::int) END,
       status_updated_at=now(), status_updated_by=$5 WHERE id=$1 RETURNING corridor_id`,
    [c.req.param('id'), v.status, v.note, v.hours, who])
  if (!rows.length) return c.json({ error: 'Jalur alternatif tidak ditemukan' }, 404)
  return c.json(await getCorridor(rows[0].corridor_id))
})

app.delete('/api/alts/:id', async (c) => {
  const { rows } = await pool.query('DELETE FROM alt_routes WHERE id = $1 RETURNING corridor_id', [c.req.param('id')])
  if (!rows.length) return c.json({ error: 'Jalur alternatif tidak ditemukan' }, 404)
  return c.json(await getCorridor(rows[0].corridor_id))
})

// --- Marker ---
const MARKER_SQL = `
  SELECT m.*, c.name AS category_name, c.color, c.icon,
    COALESCE((SELECT json_agg(json_build_object('id', i.id, 'url', '/uploads/' || i.filename) ORDER BY i.id)
              FROM marker_images i WHERE i.marker_id = m.id), '[]') AS images
  FROM markers m JOIN categories c ON c.id = m.category_id`

const getMarker = async (id) => (await pool.query(`${MARKER_SQL} WHERE m.id = $1`, [id])).rows[0]

// Publik hanya melihat marker aktif; admin (login) melihat semuanya.
app.get('/api/markers', async (c) => {
  const where = (await currentUser(c)) ? '' : 'WHERE m.active'
  return c.json((await pool.query(`${MARKER_SQL} ${where} ORDER BY m.id DESC`)).rows)
})

app.post('/api/markers', async (c) => {
  const { value: v, error } = parseMarker(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  const { rows } = await pool.query(
    `INSERT INTO markers (category_id, title, description, lat, lng, trigger_radius, voice_text, active, announce)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [v.category_id, v.title, v.description, v.lat, v.lng, v.trigger_radius, v.voice_text, v.active, v.announce])
  return c.json(await getMarker(rows[0].id), 201)
})

app.put('/api/markers/:id', async (c) => {
  const { value: v, error } = parseMarker(await c.req.json().catch(() => ({})))
  if (error) return c.json({ error }, 400)
  const { rowCount } = await pool.query(
    `UPDATE markers SET category_id=$2, title=$3, description=$4, lat=$5, lng=$6,
       trigger_radius=$7, voice_text=$8, active=$9, announce=$10, updated_at=now() WHERE id=$1`,
    [c.req.param('id'), v.category_id, v.title, v.description, v.lat, v.lng, v.trigger_radius, v.voice_text, v.active, v.announce])
  if (!rowCount) return c.json({ error: 'Marker tidak ditemukan' }, 404)
  return c.json(await getMarker(c.req.param('id')))
})

app.delete('/api/markers/:id', async (c) => {
  const id = c.req.param('id')
  const files = (await pool.query('SELECT filename FROM marker_images WHERE marker_id=$1', [id])).rows
  const { rowCount } = await pool.query('DELETE FROM markers WHERE id=$1', [id])
  if (!rowCount) return c.json({ error: 'Marker tidak ditemukan' }, 404)
  files.forEach((f) => rmFile(f.filename))
  return c.json({ ok: true })
})

app.post('/api/markers/:id/images', async (c) => {
  const id = Number(c.req.param('id'))
  if (!(await pool.query('SELECT 1 FROM markers WHERE id=$1', [id])).rowCount)
    return c.json({ error: 'Marker tidak ditemukan' }, 404)
  const body = await c.req.parseBody({ all: true })
  const files = [body.files].flat().filter((f) => f instanceof File)
  for (const f of files) {
    if (!IMG_EXT[f.type]) return c.json({ error: 'Hanya JPG, PNG, atau WebP' }, 400)
    if (f.size > MAX_IMG) return c.json({ error: 'Maksimal 5 MB per gambar' }, 400)
  }
  for (const f of files) {
    const filename = `${randomUUID()}.${IMG_EXT[f.type]}`
    writeFileSync(new URL(filename, UPLOADS), Buffer.from(await f.arrayBuffer()))
    await pool.query('INSERT INTO marker_images (marker_id, filename) VALUES ($1,$2)', [id, filename])
  }
  return c.json(await getMarker(id), 201)
})

app.delete('/api/images/:id', async (c) => {
  const { rows } = await pool.query('DELETE FROM marker_images WHERE id=$1 RETURNING filename', [c.req.param('id')])
  if (!rows.length) return c.json({ error: 'Gambar tidak ditemukan' }, 404)
  rmFile(rows[0].filename)
  return c.json({ ok: true })
})

function rmFile(name) {
  try { unlinkSync(new URL(name, UPLOADS)) } catch {}
}

app.onError((e, c) => {
  console.error(e)
  return c.json({ error: 'Terjadi kesalahan server' }, 500)
})

await migrate()
await ensureAdmin()
await startTrafficTiles()
startBackupSchedule(backups)
monitor.start()
trafficWatch?.start()
serve({ fetch: app.fetch, port: 3001 }, () => console.log('API di http://localhost:3001'))
