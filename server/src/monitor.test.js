import test from 'node:test'
import assert from 'node:assert/strict'
import { uptimeRatio, worst } from './monitor.js'

const H = 3600_000
const now = Date.now()

test('uptimeRatio: penuh, setengah, dan jeda tanpa data dihitung tidak aktif', () => {
  assert.equal(uptimeRatio(1440, now - 30 * H, now, 24 * H, 1), 1) // diperiksa tiap menit selama 24 jam, semuanya baik
  assert.equal(uptimeRatio(720, now - 30 * H, now, 24 * H, 1), 0.5) // hanya separuh pemeriksaan tercatat (server sempat mati)
})

test('uptimeRatio: pemantauan baru berjalan, jadi hanya waktu sejak pantau pertama yang dihitung', () => {
  assert.equal(uptimeRatio(10, now - 10 * 60_000, now, 24 * H, 1), 1) // 10 menit, 10 pemeriksaan
  assert.equal(uptimeRatio(null ?? 0, null, now, 24 * H, 1), null) // belum ada data sama sekali
})

test('uptimeRatio: komponen yang diperiksa tiap 10 menit', () => {
  assert.equal(uptimeRatio(6, now - H, now, H, 10), 1) // 1 jam / 10 menit = 6 pemeriksaan
  assert.equal(uptimeRatio(9, now - H, now, H, 10), 1) // tidak pernah lebih dari 100%
})

test('worst: status terburuk menang', () => {
  assert.equal(worst(['ok', 'warn', 'ok']), 'warn')
  assert.equal(worst(['ok', 'down', 'warn']), 'down')
  assert.equal(worst(['ok', 'ok']), 'ok')
  assert.equal(worst([]), 'ok')
})
