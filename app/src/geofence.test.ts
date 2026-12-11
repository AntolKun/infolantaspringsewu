import test from 'node:test'
import assert from 'node:assert/strict'
import { bearing, destination, distance, due, dueSide, sideOf } from './geofence.ts'

const marker = { id: 1, lat: 0.001, lng: 0, trigger_radius: 100 } // ± 111 m di utara titik (0,0)
const at = (lat: number, extra = {}) => ({ lat, lng: 0, ...extra })

test('jarak dan arah', () => {
  assert.ok(Math.abs(distance({ lat: 0, lng: 0 }, { lat: 0.001, lng: 0 }) - 111.2) < 1)
  assert.ok(Math.abs(bearing({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })) < 0.01) // utara
  assert.ok(Math.abs(bearing({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) - 90) < 0.01) // timur
  const p = destination({ lat: -5.36, lng: 104.97 }, 45, 500)
  assert.ok(Math.abs(distance({ lat: -5.36, lng: 104.97 }, p) - 500) < 1)
})

test('mendekati: diumumkan sekali saja', () => {
  const seen = new Set<number>()
  const driving = at(0.0003, { heading: 0, speed: 5 }) // ± 78 m, menuju titik
  assert.deepEqual(due(driving, [marker], seen).map((m) => m.id), [1])
  assert.deepEqual(due(driving, [marker], seen), []) // tidak berulang
})

test('menjauh tidak diumumkan', () => {
  assert.deepEqual(due(at(0.0003, { heading: 180, speed: 5 }), [marker], new Set()), [])
})

test('keluar zona lalu kembali: diumumkan lagi', () => {
  const seen = new Set<number>()
  due(at(0.0003, { heading: 0, speed: 5 }), [marker], seen)
  due(at(-0.002, { heading: 0, speed: 5 }), [marker], seen) // > 1,5× radius
  assert.equal(due(at(0.0003, { heading: 0, speed: 5 }), [marker], seen).length, 1)
})

test('makin cepat, peringatan makin awal', () => {
  const far = (speed: number) => at(-0.0004, { heading: 0, speed }) // ± 155 m dari titik
  assert.equal(due(far(5), [marker], new Set()).length, 0) // radius efektif 100 m
  assert.equal(due(far(25), [marker], new Set()).length, 1) // 25 m/s × 8 s = 200 m
})

test('sisi kiri/kanan dihitung dari pergeseran terhadap arah gerak', () => {
  const driving = { lat: 0, lng: 0, heading: 0, speed: 10 } // menuju utara
  assert.equal(sideOf(driving, { lat: 0.0007, lng: 0.0002 }), 'kanan') // ± 22 m di timur
  assert.equal(sideOf(driving, { lat: 0.0007, lng: -0.0002 }), 'kiri')
  assert.equal(sideOf(driving, { lat: 0.0007, lng: 0.00005 }), null) // ± 5 m: tepat di depan
  assert.equal(sideOf({ ...driving, heading: 180 }, { lat: 0.0007, lng: 0.0002 }), null) // di belakang
  assert.equal(sideOf({ ...driving, speed: 0 }, { lat: 0.0007, lng: 0.0002 }), null) // arah tak dipercaya
  assert.equal(sideOf({ ...driving, heading: 180, speed: 10 }, { lat: -0.0007, lng: 0.0002 }), 'kiri') // menuju selatan
})

test('tahap 2: sisi disebut sekali, hanya setelah diumumkan dan sudah dekat', () => {
  const t = { id: 1, lat: 0.0007, lng: 0.0002, trigger_radius: 300 }
  const announced = new Set<number>()
  const sided = new Set<number>()
  const near = { lat: 0, lng: 0, heading: 0, speed: 10 } // ± 82 m
  assert.deepEqual(dueSide(near, [t], announced, sided), []) // belum diumumkan
  announced.add(1)
  assert.deepEqual(dueSide({ ...near, lat: -0.002 }, [t], announced, sided), []) // masih jauh (± 300 m)
  assert.deepEqual(dueSide(near, [t], announced, sided).map((x) => [x.t.id, x.side]), [[1, 'kanan']])
  assert.deepEqual(dueSide(near, [t], announced, sided), []) // tidak berulang
  announced.delete(1) // pengguna sudah menjauh
  dueSide(near, [t], announced, sided)
  assert.equal(sided.has(1), false) // direset
})

test('diam di dekat titik (tanpa arah): tetap diumumkan', () => {
  assert.equal(due(at(0.0005, { heading: null, speed: 0 }), [marker], new Set()).length, 1)
})
