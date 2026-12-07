import test from 'node:test'
import assert from 'node:assert/strict'
import { parseTile, createTrafficTiles } from './traffic.js'

test('parseTile: hanya koordinat tile yang wajar', () => {
  assert.deepEqual(parseTile('13', '6455', '4117'), { z: 13, x: 6455, y: 4117 })
  assert.equal(parseTile('5', '1', '1'), null) // terlalu jauh
  assert.equal(parseTile('19', '1', '1'), null)
  assert.equal(parseTile('10', '1024', '0'), null) // x di luar 0..1023
  assert.equal(parseTile('10', '1', '-1'), null)
  assert.equal(parseTile('10', '1e3', '1'), null)
  assert.equal(parseTile('10', '../x', '1'), null)
})

test('tile disimpan sebentar: dua permintaan satu pengambilan, lalu kedaluwarsa', async () => {
  let calls = 0
  let t = 1000
  const tiles = createTrafficTiles({
    key: 'k',
    now: () => t,
    ttlMs: 60000,
    fetchImpl: async () => { calls++; return new Response(new Uint8Array([1, 2, 3])) },
  })
  const tile = { z: 13, x: 1, y: 1 }
  await Promise.all([tiles.get(tile), tiles.get(tile)])
  await tiles.get(tile)
  assert.equal(calls, 1)
  t += 61000
  await tiles.get(tile)
  assert.equal(calls, 2)
})

test('galat TomTom tidak membocorkan key', async () => {
  const tiles = createTrafficTiles({ key: 'RAHASIA', fetchImpl: async () => new Response('x', { status: 403 }) })
  await assert.rejects(tiles.get({ z: 13, x: 1, y: 1 }), (e) => !/RAHASIA/.test(e.message))
})
