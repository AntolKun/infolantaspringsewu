import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepare, CATEGORIES } from './pois.js'

const data = JSON.parse(readFileSync(new URL('./data/spbu-pertashop.json', import.meta.url), 'utf8'))

test('data SPBU dan Pertashop: 22 titik, semua valid, di sekitar Pringsewu', () => {
  const { rows, errors } = prepare(data)
  assert.deepEqual(errors, [])
  assert.equal(rows.length, 22)
  assert.equal(rows.filter((r) => r.category === 'SPBU').length, 11)
  assert.equal(rows.filter((r) => r.category === 'Pertashop').length, 11)
  for (const r of rows) {
    assert.ok(r.lat > -5.6 && r.lat < -5.1 && r.lng > 104.7 && r.lng < 105.2, `${r.title} di luar Pringsewu`)
    assert.ok(CATEGORIES[r.category])
    assert.doesNotMatch(r.voice_text, /\d{2}\.\d{3}|2P\./i, `${r.title}: nomor registrasi ikut dibacakan`)
  }
})

test('prepare: kategori tak dikenal, koordinat salah, dan judul kembar ditolak', () => {
  const base = { category: 'SPBU', title: 'A', lat: -5.3, lng: 104.9 }
  assert.equal(prepare([{ ...base, category: 'Lain' }]).errors.length, 1)
  assert.equal(prepare([{ ...base, lat: 99 }]).errors.length, 1)
  assert.equal(prepare([base, { ...base, title: 'a' }]).errors.length, 1)
  assert.equal(prepare([base]).errors.length, 0)
})
