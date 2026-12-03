import test from 'node:test'
import assert from 'node:assert/strict'
import { distanceToLine, length, overlapFraction } from './geo.ts'

type L = [number, number][]
const east = (from: number, to: number, lat = 0): L => [[lat, from], [lat, to]] // 0.001° ≈ 111 m

test('length dan distanceToLine', () => {
  assert.ok(Math.abs(length(east(0, 0.01)) - 1112) < 3)
  assert.ok(Math.abs(distanceToLine([0.0005, 0.005], east(0, 0.01)) - 55.6) < 1) // 0.0005° di utara garis
  assert.ok(distanceToLine([0, 0.02], east(0, 0.01)) > 1000) // di luar ujung garis: jarak ke ujung terdekat
})

test('overlapFraction: berimpit penuh, tidak berimpit, dan setengah berimpit', () => {
  const corridor = east(0, 0.01)
  assert.equal(overlapFraction(east(0, 0.01), corridor), 1)
  assert.equal(overlapFraction(east(0, 0.01, 0.01), corridor), 0) // sejajar tapi ± 1,1 km jauhnya
  const half = overlapFraction(east(0, 0.02), corridor) // separuh pertama berimpit
  assert.ok(half > 0.45 && half < 0.55)
})

test('overlapFraction: jalur alternatif yang menyimpang di tengah (bypass) hanya berimpit di ujungnya', () => {
  const bypass: L = [[0, 0], [0.004, 0.003], [0.004, 0.007], [0, 0.01]]
  assert.ok(overlapFraction(bypass, east(0, 0.01)) < 0.25)
})
