import test from 'node:test'
import assert from 'node:assert/strict'
import { announce, guideAt, pointAt, prepare, snap, type RouteData } from './route.ts'

// Rute berbentuk "L": 111 m ke utara, lalu 111 m ke timur (0.001° ≈ 111 m).
const r = prepare({
  distance: 222,
  duration: 30,
  geometry: [[0, 0], [0.001, 0], [0.001, 0.001]],
  steps: [
    { type: 1, text: 'Mulai', say: 'Mulai ke utara', street: '', distance: 111, start: 0 },
    { type: 10, text: 'Belok kanan', say: 'Belok kanan ke Jalan Baru', street: 'Jalan Baru', distance: 111, start: 1 },
    { type: 4, text: 'Tiba', say: 'Anda telah tiba di tujuan', street: '', distance: 0, start: 2 },
  ],
} satisfies RouteData)

test('snap: di tengah segmen pertama', () => {
  const s = snap(r, { lat: 0.0005, lng: 0 })
  assert.ok(s.off < 1)
  assert.ok(Math.abs(s.along - 55.6) < 1)
})

test('snap: jauh dari rute → off besar', () => {
  assert.ok(snap(r, { lat: 0.0005, lng: 0.01 }).off > 500)
})

test('guideAt: belokan berikutnya, lalu tujuan setelah belokan dilewati', () => {
  const g1 = guideAt(r, 55)
  assert.equal(g1.index, 1)
  assert.ok(Math.abs(g1.toNext - 56) < 2)
  const g2 = guideAt(r, 150) // sudah lewat belokan
  assert.equal(g2.index, 2)
  assert.ok(Math.abs(g2.remaining - 72) < 2)
})

test('announce: jauh sekali, dekat sekali, tidak berulang', () => {
  const said = new Set<string>()
  const step = r.steps[1]
  assert.equal(announce(900, step, 1, 10, said), null) // belum waktunya
  assert.equal(announce(300, step, 1, 10, said), 'Dalam 300 meter, belok kanan ke Jalan Baru')
  assert.equal(announce(290, step, 1, 10, said), null) // tidak mengulang
  assert.equal(announce(60, step, 1, 10, said), 'Belok kanan ke Jalan Baru')
  assert.equal(announce(40, step, 1, 10, said), null)
})

test('announce: tujuan hanya diberi tahu sekali dari jauh, tanpa "telah tiba" ganda', () => {
  const said = new Set<string>()
  const tujuan = { type: 6, text: '', say: 'Anda telah tiba. Tujuan ada di sebelah kiri', street: '', distance: 0, start: 2 }
  assert.equal(announce(400, tujuan, 2, 10, said), null) // masih di luar jarak pemberitahuan (350 m pada 10 m/s)
  assert.equal(announce(300, tujuan, 2, 10, said), 'Tujuan Anda dalam 300 meter di sebelah kiri')
  assert.equal(announce(60, tujuan, 2, 10, said), null) // saat dekat tidak ada kalimat lagi
})

test('announce: kendaraan cepat diberi tahu lebih awal', () => {
  assert.equal(announce(500, r.steps[1], 1, 5, new Set()), null) // 5 m/s: pemberitahuan jauh baru di 350 m
  assert.ok(announce(500, r.steps[1], 1, 30, new Set())) // 30 m/s: sudah di 540 m
})

test('pointAt: di ujung segmen dan arah geraknya', () => {
  const p = pointAt(r, 111.19)
  assert.ok(Math.abs(p.lat - 0.001) < 1e-5)
  const start = pointAt(r, 10)
  assert.ok(start.heading < 1) // utara
  const end = pointAt(r, 180)
  assert.ok(Math.abs(end.heading - 90) < 1) // timur
})
