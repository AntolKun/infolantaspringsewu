import test from 'node:test'
import assert from 'node:assert/strict'
import { altForTravel, offerFor, overlapWith, sample, type Corridor } from './corridor.ts'
import { prepare, type RouteData } from './route.ts'

// Garis lurus ke timur di khatulistiwa: 0.001° ≈ 111 m.
const line = (from: number, to: number): [number, number][] => [[0, from], [0, to]]
const route = (g: [number, number][]) => prepare({ distance: 2200, duration: 200, geometry: g, steps: [] } satisfies RouteData)

const corridor: Corridor = {
  id: 1, name: 'Jl. Utama', description: '', geometry: line(0.005, 0.015), status: 'macet', status_note: '',
  status_until: null, status_updated_at: '', status_updated_by: '', source: 'manual',
  alts: [{ id: 1, name: 'Lewat selatan', description: '', geometry: [[0, 0.005], [0.003, 0.01], [0, 0.015]], status: 'lancar', status_note: '', source: 'belum' }],
}

test('sample: jarak antar titik ±50 m dan ujung-ujungnya ikut', () => {
  const s = sample(line(0, 0.01), 50) // ± 1112 m
  assert.ok(s.length >= 22 && s.length <= 24)
  assert.equal(s[0].lng, 0)
  assert.ok(Math.abs(s[s.length - 1].lng - 0.01) < 1e-9)
})

test('overlapWith: rute yang menyusuri koridor (searah)', () => {
  const o = overlapWith(route(line(0, 0.02)), corridor)!
  assert.ok(o.forward)
  assert.ok(Math.abs(o.enter - 556) < 60 && Math.abs(o.exit - 1668) < 60)
})

test('overlapWith: melaju berlawanan arah → forward=false, pintu masuk di ujung timur', () => {
  const o = overlapWith(route(line(0.02, 0)), corridor)!
  assert.equal(o.forward, false)
  assert.ok(Math.abs(o.enter - 556) < 60) // 0.005° dari titik awal rute
})

test('overlapWith: rute yang hanya memotong atau jauh dari koridor diabaikan', () => {
  assert.equal(overlapWith(route([[0.002, 0.01], [-0.002, 0.01]]), corridor), null) // memotong tegak lurus
  assert.equal(overlapWith(route([[0.01, 0], [0.01, 0.02]]), corridor), null) // sejajar tapi ± 1,1 km jauhnya
  assert.equal(overlapWith(route(line(0.005, 0.008)), corridor), null) // hanya sebagian kecil koridor
})

test('altForTravel: dibalik bila melaju berlawanan arah dengan penggambaran alternatif', () => {
  const alt = corridor.alts[0]
  assert.deepEqual(altForTravel(corridor, alt, true), alt.geometry) // searah → apa adanya
  assert.deepEqual(altForTravel(corridor, alt, false), [...alt.geometry].reverse())
  const reversedAlt = { ...alt, geometry: [...alt.geometry].reverse() } // digambar dari ujung timur
  assert.deepEqual(altForTravel(corridor, reversedAlt, true), alt.geometry) // melaju ke timur → harus dari barat
})

test('offerFor: hanya saat koridor macet/tutup, belum ditanya, dan sudah dekat', () => {
  const o = overlapWith(route(line(0, 0.02)), corridor)!
  const none = new Set<number>()
  assert.equal(offerFor([o], 0, 10, none), null) // masih ± 556 m, di luar 500 m
  const near = offerFor([o], 100, 10, none)
  assert.ok(near && near.alt.name === 'Lewat selatan')
  assert.ok(near.toEntry > 400 && near.toEntry < 500)
  assert.equal(offerFor([o], 100, 10, new Set([1])), null) // sudah pernah ditanya
  assert.equal(offerFor([o], 700, 10, none), null) // sudah masuk koridor: terlambat
  assert.ok(offerFor([o], 0, 25, none)) // 25 m/s → jarak 750 m, 556 m sudah termasuk
  const lancar = { ...o, corridor: { ...corridor, status: 'lancar' as const } }
  assert.equal(offerFor([lancar], 100, 10, none), null)
  const padat = { ...o, corridor: { ...corridor, status: 'padat' as const } }
  assert.equal(offerFor([padat], 100, 10, none), null) // padat tidak memicu tawaran
  const tanpaAlt = { ...o, corridor: { ...corridor, alts: [] } }
  assert.equal(offerFor([tanpaAlt], 100, 10, none), null)
})

test('offerFor: alternatif tetap ditawarkan walau belum dipantau atau ikut macet, kecuali ditutup', () => {
  const o = overlapWith(route(line(0, 0.02)), corridor)!
  const none = new Set<number>()
  const alt = corridor.alts[0]
  const withAlt = (a: Partial<typeof alt>) => ({ ...o, corridor: { ...corridor, alts: [{ ...alt, ...a }] } })
  assert.ok(offerFor([withAlt({ source: 'belum' })], 100, 10, none)) // belum dipantau: tetap
  assert.ok(offerFor([withAlt({ status: 'macet', source: 'manual' })], 100, 10, none)) // ikut macet: tetap, demi pengalihan arus
  assert.equal(offerFor([withAlt({ status: 'tutup', source: 'manual' })], 100, 10, none), null) // ditutup: tidak bisa dilalui
  // dua alternatif: yang ditutup dilewati, yang berikutnya dipakai
  const dua = { ...o, corridor: { ...corridor, alts: [{ ...alt, id: 1, status: 'tutup' as const }, { ...alt, id: 2, name: 'Lewat utara' }] } }
  assert.equal(offerFor([dua], 100, 10, none)?.alt.name, 'Lewat utara')
})
