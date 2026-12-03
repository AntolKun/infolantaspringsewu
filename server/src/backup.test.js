// Tes integrasi: memakai Postgres sungguhan, tetapi di database SEMENTARA (satlantas_backup_test), bukan data aplikasi.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { BackupError, createBackupService } from './backup.js'

const BASE = process.env.DATABASE_URL ?? 'postgres://satlantas:satlantas@localhost:5432/satlantas'
const TEST_DB = 'satlantas_backup_test'
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')

const admin = new pg.Pool({ connectionString: BASE })
let available = true
try { await admin.query('SELECT 1') } catch { available = false }
const skip = available ? false : 'Postgres tidak tersedia'

let pool, dir, uploads, backupDir, svc
if (available) {
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB}`)
  await admin.query(`CREATE DATABASE ${TEST_DB}`)
  pool = new pg.Pool({ connectionString: BASE.replace(/\/[^/]+$/, `/${TEST_DB}`) })
  await pool.query(schema)
  dir = mkdtempSync(join(tmpdir(), 'backup-test-'))
  uploads = join(dir, 'uploads')
  backupDir = join(dir, 'backups')
  mkdirSync(uploads)
  svc = createBackupService({ pool, uploadsDir: uploads, backupDir, afterRestore: () => pool.query(schema) })
}

after(async () => {
  if (!available) return
  await pool.end()
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB}`)
  await admin.end()
  rmSync(dir, { recursive: true, force: true })
})

const q = async (sql, params) => (await pool.query(sql, params)).rows
const titles = async () => (await q('SELECT title FROM markers ORDER BY id')).map((r) => r.title)
const GEOM = [[-5.36, 104.97], [-5.37, 104.98]]
const FOTO = Buffer.from([1, 2, 3, 4, 5])

async function seed() {
  const m = (await q("INSERT INTO markers (category_id, title, lat, lng) VALUES (3, 'Pos A', -5.36, 104.97) RETURNING id"))[0].id
  await q("INSERT INTO marker_images (marker_id, filename) VALUES ($1, 'foto1.png')", [m])
  writeFileSync(join(uploads, 'foto1.png'), FOTO)
  const c = (await q("INSERT INTO corridors (name, geometry, status, status_note) VALUES ('Jl. Utama', $1, 'macet', 'antre') RETURNING id", [JSON.stringify(GEOM)]))[0].id
  await q("INSERT INTO alt_routes (corridor_id, name, geometry) VALUES ($1, 'Lewat utara', $2)", [c, JSON.stringify(GEOM)])
  await q("INSERT INTO users (username, name, password_hash) VALUES ('petugas', 'Petugas', 'hash-rahasia')")
  return m
}

test('backup lalu pulih: data, foto, dan urutan ID kembali seperti semula', { skip }, async () => {
  const markerId = await seed()
  const b = await svc.create('manual')
  assert.equal(svc.list().length, 1)
  const files = unzipSync(readFileSync(join(backupDir, b.name)))
  assert.ok(files['data.json'] && files['uploads/foto1.png'], 'zip memuat data.json dan foto')

  // ubah banyak hal setelah backup
  await q('DELETE FROM markers')
  await q("INSERT INTO markers (category_id, title, lat, lng) VALUES (1, 'Marker baru', -5.4, 105.0)")
  await q("UPDATE corridors SET name = 'Diganti', status = 'lancar'")
  await q("UPDATE settings SET value = 'google' WHERE key = 'map_provider'")
  rmSync(join(uploads, 'foto1.png'))

  const r = await svc.restore(readFileSync(join(backupDir, b.name)))
  assert.equal(r.photos, 1)

  assert.deepEqual(await titles(), ['Pos A'])
  assert.equal((await q('SELECT id FROM markers'))[0].id, markerId, 'ID marker sama')
  assert.equal((await q('SELECT count(*)::int n FROM marker_images'))[0].n, 1)
  assert.deepEqual(readFileSync(join(uploads, 'foto1.png')), FOTO, 'isi foto sama')
  const c = (await q('SELECT name, status, status_note, geometry FROM corridors'))[0]
  assert.equal(c.name, 'Jl. Utama')
  assert.equal(c.status, 'macet')
  assert.deepEqual(c.geometry, GEOM, 'geometri (jsonb) kembali sama')
  assert.equal((await q("SELECT count(*)::int n FROM alt_routes"))[0].n, 1)
  assert.equal((await q("SELECT value FROM settings WHERE key = 'map_provider'"))[0].value, 'leaflet')
  assert.equal((await q("SELECT password_hash FROM users WHERE username = 'petugas'"))[0].password_hash, 'hash-rahasia')

  // urutan ID dilanjutkan dari data yang dipulihkan, bukan dari nilai sebelum pulih
  const next = (await q("INSERT INTO markers (category_id, title, lat, lng) VALUES (1, 'Berikut', -5.4, 105.0) RETURNING id"))[0].id
  assert.equal(next, markerId + 1)

  assert.ok(svc.list().some((x) => x.kind === 'sebelum-pulih'), 'backup pengaman dibuat sebelum memulihkan')
})

test('file yang bukan backup ditolak dan data tidak berubah', { skip }, async () => {
  const before = await titles()
  await assert.rejects(() => svc.restore(Buffer.from('ini bukan zip')), BackupError)
  await assert.rejects(() => svc.restore(Buffer.from(zipSync({ 'catatan.txt': strToU8('halo') }))), /data\.json/)
  await assert.rejects(() => svc.restore(Buffer.from(zipSync({ 'data.json': strToU8('{rusak') }))), /rusak/)
  await assert.rejects(() => svc.restore(Buffer.from(zipSync({ 'data.json': strToU8(JSON.stringify({ version: 99, tables: {} })) }))), /Format/)
  assert.deepEqual(await titles(), before)
})

test('pemulihan yang gagal di tengah dibatalkan seluruhnya', { skip }, async () => {
  const before = { titles: await titles(), corridors: (await q('SELECT name FROM corridors')).length }
  const latest = svc.list().find((b) => b.kind === 'manual')
  const data = JSON.parse(strFromU8(unzipSync(readFileSync(join(backupDir, latest.name)))['data.json']))
  data.tables.markers[0].category_id = 9999 // melanggar foreign key → gagal di tengah proses
  const bad = Buffer.from(zipSync({ 'data.json': strToU8(JSON.stringify(data)) }))
  await assert.rejects(() => svc.restore(bad), (e) => e instanceof BackupError && e.status === 500)
  assert.deepEqual(await titles(), before.titles, 'marker tetap ada')
  assert.equal((await q('SELECT name FROM corridors')).length, before.corridors, 'koridor tetap ada')
})

test('path berbahaya di dalam zip diabaikan', { skip }, async () => {
  const latest = svc.list().find((b) => b.kind === 'manual')
  const data = unzipSync(readFileSync(join(backupDir, latest.name)))['data.json']
  const evil = Buffer.from(zipSync({
    'data.json': data,
    'uploads/../../evil.txt': strToU8('jahat'),
    'uploads/.hidden': strToU8('jahat'),
    'uploads/sub/dalam.png': strToU8('jahat'),
    'uploads/ok.png': strToU8('aman'),
  }))
  await svc.restore(evil)
  assert.deepEqual(readdirSync(uploads), ['ok.png'], 'hanya nama file yang aman yang ditulis')
  assert.ok(!existsSync(join(dir, 'evil.txt')) && !existsSync(join(dir, '..', 'evil.txt')))
})

test('nama backup divalidasi, dan backup otomatis lama dipangkas (14 terakhir)', { skip }, async () => {
  assert.equal(svc.pathOf('../rahasia.zip'), null)
  assert.equal(svc.pathOf('backup-20261202-010101-manual.zip.exe'), null)
  assert.throws(() => svc.remove('../../etc/passwd'), BackupError)

  for (let d = 1; d <= 15; d++) writeFileSync(join(backupDir, `backup-202601${String(d).padStart(2, '0')}-000000-otomatis.zip`), 'x')
  await svc.create('otomatis')
  const auto = svc.list().filter((b) => b.kind === 'otomatis')
  assert.equal(auto.length, 14)
  assert.ok(auto[0].at > auto[1].at, 'urut dari yang terbaru')
  assert.ok(!auto.some((b) => b.name.includes('20260101')), 'yang paling lama yang dibuang')
})
