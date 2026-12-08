import test from 'node:test'
import assert from 'node:assert/strict'
import { parseTile, inCoverage, createTrafficTiles, TileLimit } from './traffic.js'

test('parseTile: hanya bentuk tile yang sah', () => {
  assert.deepEqual(parseTile('13', '6455', '4117'), { z: 13, x: 6455, y: 4117 })
  assert.equal(parseTile('10', '1024', '0'), null) // x di luar 0..1023
  assert.equal(parseTile('10', '1', '-1'), null)
  assert.equal(parseTile('10', '1e3', '1'), null)
  assert.equal(parseTile('10', '../x', '1'), null)
  assert.equal(parseTile('23', '1', '1'), null)
})

test('inCoverage: hanya Lampung dan zoom 9–16', () => {
  assert.ok(inCoverage({ z: 13, x: 6484, y: 4217 })) // sekitar Pringsewu
  assert.ok(inCoverage({ z: 16, x: 51872, y: 33742 }))
  assert.equal(inCoverage({ z: 8, x: 202, y: 131 }), false) // terlalu jauh
  assert.equal(inCoverage({ z: 17, x: 103744, y: 67484 }), false)
  assert.equal(inCoverage({ z: 13, x: 6527, y: 4237 }), false) // Jakarta (±-6.2, 106.8): di luar Lampung
  assert.equal(inCoverage({ z: 13, x: 6500, y: 4080 }), false) // di utara khatulistiwa
  assert.ok(inCoverage({ z: 13, x: 6485, y: 4182 })) // Bandar Lampung (±-5.43, 105.26)
})

const png = () => new Response(new Uint8Array([1, 2, 3]))
const tile = { z: 13, x: 1, y: 1 }

test('tile disimpan sebentar: dua permintaan satu pengambilan, lalu kedaluwarsa', async () => {
  let calls = 0
  let t = 1000
  const tiles = createTrafficTiles({ key: 'k', now: () => t, ttlMs: 60000, fetchImpl: async () => { calls++; return png() } })
  await Promise.all([tiles.get(tile), tiles.get(tile)])
  await tiles.get(tile)
  assert.equal(calls, 1)
  t += 61000
  await tiles.get(tile)
  assert.equal(calls, 2)
})

test('galat TomTom tidak membocorkan key', async () => {
  const tiles = createTrafficTiles({ key: 'RAHASIA', fetchImpl: async () => new Response('x', { status: 403 }) })
  await assert.rejects(tiles.get(tile), (e) => !/RAHASIA/.test(e.message))
})

test('pagar harian: pengambilan dihitung, cache tetap dilayani, lalu ditolak setelah penuh', async () => {
  let t = Date.parse('2026-12-08T10:00:00Z')
  let calls = 0
  const tiles = createTrafficTiles({ key: 'k', now: () => t, dailyCap: 2, fetchImpl: async () => { calls++; return png() } })
  await tiles.get({ z: 13, x: 1, y: 1 })
  await tiles.get({ z: 13, x: 2, y: 1 })
  assert.equal(tiles.stats().today, 2)
  await tiles.get({ z: 13, x: 1, y: 1 }) // dari cache, tidak menambah hitungan
  assert.equal(calls, 2)
  await assert.rejects(tiles.get({ z: 13, x: 3, y: 1 }), TileLimit)
  assert.equal(calls, 2) // tidak menghubungi TomTom setelah penuh
  t = Date.parse('2026-12-09T00:05:00Z') // hari berganti: hitungan mulai lagi
  await tiles.get({ z: 13, x: 3, y: 1 })
  assert.equal(tiles.stats().today, 1)
})

test('hitungan awal dari database ikut dihitung dan disimpan bertahap', async () => {
  const saved = []
  const tiles = createTrafficTiles({ key: 'k', dailyCap: 5, initialToday: 4, persist: async (d, n) => saved.push([d, n]), fetchImpl: async () => png() })
  await tiles.get({ z: 13, x: 1, y: 1 })
  await assert.rejects(tiles.get({ z: 13, x: 2, y: 1 }), TileLimit) // 4 + 1 = batas
  await tiles.flush()
  assert.equal(saved.length, 1)
  assert.equal(saved[0][1], 1)
})

test('TomTom 429: layer dijeda dan tidak ditanya terus', async () => {
  let t = 0
  let calls = 0
  const tiles = createTrafficTiles({ key: 'k', now: () => t, fetchImpl: async () => { calls++; return new Response('', { status: 429 }) } })
  await assert.rejects(tiles.get({ z: 13, x: 1, y: 1 }), TileLimit)
  await assert.rejects(tiles.get({ z: 13, x: 2, y: 1 }), TileLimit)
  assert.equal(calls, 1) // permintaan kedua langsung ditolak tanpa menghubungi TomTom
  assert.ok(tiles.stats().pausedUntil)
  t += 16 * 60 * 1000 // jeda 15 menit lewat
  await assert.rejects(tiles.get({ z: 13, x: 3, y: 1 }), TileLimit)
  assert.equal(calls, 2) // dicoba lagi
})
