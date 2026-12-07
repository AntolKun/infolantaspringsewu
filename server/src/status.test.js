import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, summarize, effective, samplePoints, FRESH_MS } from './status.js'

test('classify: ambang dan histeresis', () => {
  assert.equal(classify(0.9), 'lancar')
  assert.equal(classify(0.6), 'padat')
  assert.equal(classify(0.3), 'macet')
  assert.equal(classify(0.77, 'padat'), 'padat') // baru lewat batas: belum dianggap pulih
  assert.equal(classify(0.82, 'padat'), 'lancar')
  assert.equal(classify(0.52, 'macet'), 'macet')
  assert.equal(classify(0.6, 'macet'), 'padat')
  assert.equal(classify(0.9, 'tutup'), 'lancar')
})

const pt = (key, current, free, confidence = 1, closed = false) => ({ key, current, free, confidence, closed })

test('summarize: ruas kembar dihitung sekali, keyakinan rendah diabaikan, ambil terburuk', () => {
  assert.equal(summarize([]), null)
  assert.equal(summarize([null, null]), null)
  assert.equal(summarize([pt('a', 20, 40, 0.2)]), null) // tidak yakin
  const r = summarize([pt('a', 40, 40), pt('a', 10, 40), pt('b', 20, 40)]) // 'a' kedua dibuang
  assert.equal(r.ratio, 0.5)
  assert.equal(r.segments, 2)
  assert.equal(summarize([pt('a', 40, 40), pt('b', 0, 40, 1, true)]).closed, true)
})

const NOW = Date.parse('2026-12-08T10:00:00Z')
const iso = (ms) => new Date(ms).toISOString()

test('effective: manual > otomatis segar > belum dipantau', () => {
  const base = { status: 'lancar', status_note: '', status_until: null, auto_status: null, auto_ratio: null, auto_at: null }
  // manual masih berlaku menang atas otomatis
  let e = effective({ ...base, status: 'tutup', status_note: 'banjir', status_until: iso(NOW + 3600e3), auto_status: 'lancar', auto_at: iso(NOW) }, { autoOn: true, now: NOW })
  assert.deepEqual([e.status, e.source], ['tutup', 'manual'])
  // manual kedaluwarsa → pakai otomatis
  e = effective({ ...base, status: 'tutup', status_until: iso(NOW - 1000), auto_status: 'macet', auto_ratio: 0.3, auto_at: iso(NOW - 60e3) }, { autoOn: true, now: NOW })
  assert.deepEqual([e.status, e.source], ['macet', 'otomatis'])
  assert.match(e.status_note, /30%/)
  // otomatis basi → belum dipantau (bukan lancar yang meyakinkan)
  e = effective({ ...base, auto_status: 'lancar', auto_at: iso(NOW - FRESH_MS - 1000) }, { autoOn: true, now: NOW })
  assert.deepEqual([e.status, e.source], ['lancar', 'belum'])
  // tidak pernah ada data
  assert.equal(effective(base, { autoOn: true, now: NOW }).source, 'belum')
  // otomatis dimatikan: perilaku lama
  assert.equal(effective({ ...base, auto_status: 'macet', auto_at: iso(NOW) }, { autoOn: false, now: NOW }).source, 'bawaan')
  // manual tanpa batas waktu
  assert.equal(effective({ ...base, status: 'padat' }, { autoOn: false, now: NOW }).source, 'manual')
})

test('samplePoints: dibagi rata, dibatasi, titik valid', () => {
  assert.deepEqual(samplePoints([[-5, 105]]), [])
  const line = [[-5.0, 105.0], [-5.0, 105.09]] // ±10 km
  const p = samplePoints(line, 1500, 4)
  assert.equal(p.length, 4)
  assert.ok(p.every(([la, lo]) => la === -5 && lo > 105 && lo < 105.09))
  assert.equal(samplePoints([[-5, 105], [-5, 105.001]]).length, 1) // pendek: satu titik
})
