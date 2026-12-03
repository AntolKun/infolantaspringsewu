import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

// Backup = satu file .zip berisi data.json (semua tabel) dan uploads/ (foto marker).
// ponytail: seluruh isi zip diproses di memori, nyaman sampai beberapa ratus MB foto. Untuk lebih besar, pakai zip streaming.
// ponytail: backup disimpan di server yang sama; salin berkala ke tempat lain (offsite) supaya aman dari kerusakan server.

// Urutan penting untuk pemulihan (tabel yang direferensikan lebih dulu).
export const TABLES = ['categories', 'markers', 'marker_images', 'corridors', 'alt_routes', 'users', 'settings']
const SERIAL = ['categories', 'markers', 'marker_images', 'corridors', 'alt_routes', 'users'] // tabel dengan kolom id serial

export const KINDS = ['manual', 'otomatis', 'sebelum-pulih']
const NAME_RE = /^backup-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(manual|otomatis|sebelum-pulih)\.zip$/
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/ // nama file foto yang aman (tanpa "..", tanpa path)
const KEEP = { otomatis: 14, 'sebelum-pulih': 5 } // jumlah yang disimpan; "manual" hanya dihapus oleh admin

export class BackupError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

export function createBackupService({ pool, uploadsDir, backupDir, afterRestore = async () => {} }) {
  mkdirSync(backupDir, { recursive: true })
  let busy = false

  const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15) // 20261202-103000 (UTC)

  const pathOf = (name) => (NAME_RE.test(name) ? join(backupDir, name) : null)

  function list() {
    return readdirSync(backupDir)
      .map((name) => ({ name, m: name.match(NAME_RE) }))
      .filter((x) => x.m)
      .map(({ name, m }) => ({
        name,
        kind: m[7],
        size: statSync(join(backupDir, name)).size,
        at: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])).toISOString(),
      }))
      .sort((a, b) => b.at.localeCompare(a.at))
  }

  const lock = async (fn) => {
    if (busy) throw new BackupError('Proses backup atau pemulihan lain sedang berjalan. Coba lagi sebentar lagi.', 409)
    busy = true
    try { return await fn() } finally { busy = false }
  }

  function remove(name) {
    const p = pathOf(name)
    if (!p || !existsSync(p)) throw new BackupError('Backup tidak ditemukan', 404)
    unlinkSync(p)
  }

  function prune(kind) {
    if (KEEP[kind]) list().filter((b) => b.kind === kind).slice(KEEP[kind]).forEach((b) => unlinkSync(join(backupDir, b.name)))
  }

  async function snapshot(kind) {
    // satu transaksi baca-saja agar semua tabel konsisten di satu titik waktu
    const data = { version: 1, createdAt: new Date().toISOString(), tables: {} }
    const client = await pool.connect()
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      for (const t of TABLES) data.tables[t] = (await client.query(`SELECT * FROM ${t} ORDER BY 1`)).rows
      await client.query('COMMIT')
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {})
      throw e
    } finally {
      client.release()
    }

    const entries = { 'data.json': strToU8(JSON.stringify(data)) }
    for (const img of data.tables.marker_images) {
      if (!FILE_RE.test(img.filename)) continue
      try { entries[`uploads/${img.filename}`] = [readFileSync(join(uploadsDir, img.filename)), { level: 0 }] } catch { /* file foto hilang: lewati */ }
    }
    const name = `backup-${stamp()}-${kind}.zip`
    writeFileSync(join(backupDir, name), zipSync(entries, { level: 6 }))
    prune(kind)
    return list().find((b) => b.name === name)
  }

  const create = (kind = 'manual') => lock(() => snapshot(kind))

  /** Ganti SELURUH data dengan isi backup. Sebelumnya dibuat backup "sebelum-pulih" dari keadaan sekarang. */
  const restore = (buf) => lock(async () => {
    let files
    try { files = unzipSync(buf) } catch { throw new BackupError('File bukan backup yang sah (bukan zip atau rusak)') }
    if (!files['data.json']) throw new BackupError('File backup tidak memuat data.json')
    let data
    try { data = JSON.parse(strFromU8(files['data.json'])) } catch { throw new BackupError('data.json pada backup rusak') }
    if (data?.version !== 1 || !data.tables || TABLES.some((t) => !Array.isArray(data.tables[t]))) throw new BackupError('Format backup tidak dikenali')

    await snapshot('sebelum-pulih') // jaring pengaman bila salah pulih

    // hanya kolom yang benar-benar ada di tabel yang dipakai (sekaligus mencegah nama kolom aneh masuk ke SQL)
    const cols = {}
    for (const t of TABLES) {
      const r = await pool.query('SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1', [t])
      cols[t] = new Set(r.rows.map((x) => x.column_name))
    }

    const client = await pool.connect()
    const counts = {}
    try {
      await client.query('BEGIN')
      await client.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`)
      for (const t of TABLES) {
        const rows = data.tables[t]
        counts[t] = rows.length
        if (!rows.length) continue
        const use = Object.keys(rows[0]).filter((c) => cols[t].has(c)).map((c) => `"${c}"`).join(', ')
        await client.query(`INSERT INTO ${t} (${use}) SELECT ${use} FROM jsonb_populate_recordset(NULL::${t}, $1::jsonb)`, [JSON.stringify(rows)])
      }
      for (const t of SERIAL) {
        await client.query(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${t}), 1), (SELECT COUNT(*) > 0 FROM ${t}))`)
      }
      await client.query('COMMIT')
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {})
      throw new BackupError(`Pemulihan gagal dan dibatalkan, data tidak berubah: ${e.message}`, 500)
    } finally {
      client.release()
    }

    // foto: isi folder uploads diganti dengan yang ada di backup
    mkdirSync(uploadsDir, { recursive: true })
    for (const f of readdirSync(uploadsDir)) if (FILE_RE.test(f)) unlinkSync(join(uploadsDir, f))
    let photos = 0
    for (const [path, bytes] of Object.entries(files)) {
      const m = path.match(/^uploads\/([A-Za-z0-9][A-Za-z0-9._-]*)$/)
      if (m) { writeFileSync(join(uploadsDir, m[1]), bytes); photos++ }
    }
    await afterRestore() // mis. isi ulang pengaturan bawaan yang belum ada di backup lama
    return { counts, photos, createdAt: data.createdAt }
  })

  return { list, create, remove, restore, pathOf }
}

/** Backup otomatis: bila backup terakhir lebih dari 24 jam lalu (atau belum ada), buat yang baru. Dicek tiap 15 menit. */
export function startBackupSchedule(service, log = console) {
  const tick = async () => {
    const last = service.list().find((b) => b.kind !== 'sebelum-pulih')
    if (last && Date.now() - new Date(last.at).getTime() < 24 * 3600_000) return
    try {
      const b = await service.create('otomatis')
      log.log(`Backup otomatis dibuat: ${b.name}`)
    } catch (e) {
      log.error('Backup otomatis gagal:', e.message)
    }
  }
  setTimeout(tick, 30_000) // beri waktu server selesai start
  return setInterval(tick, 15 * 60_000)
}
