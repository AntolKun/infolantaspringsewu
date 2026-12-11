import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { prepare, CATEGORIES } from './pois.js'

const data = JSON.parse(readFileSync(new URL('./data/titik-bawaan.json', import.meta.url), 'utf8'))
const RAWAN = ['Rawan Laka', 'Rawan Macet', 'Rawan Bencana']

test('data bawaan: 32 titik, semua valid, di sekitar Pringsewu', () => {
  const { rows, errors } = prepare(data)
  assert.deepEqual(errors, [])
  assert.equal(rows.length, 32)
  const per = (k) => rows.filter((r) => r.category === k).length
  assert.deepEqual(
    [per('SPBU'), per('Rumah Sakit'), per('Terminal'), per('Bengkel'), per('Rawan Laka'), per('Rawan Macet'), per('Rawan Bencana')],
    [11, 6, 1, 8, 3, 2, 1],
  )
  for (const r of rows) {
    assert.ok(r.lat > -5.6 && r.lat < -5.1 && r.lng > 104.7 && r.lng < 105.2, `${r.title} di luar Pringsewu`)
    assert.ok(CATEGORIES[r.category])
    assert.doesNotMatch(r.voice_text, /\d{2}\.\d{3}|2P\./i, `${r.title}: nomor registrasi ikut dibacakan`)
  }
})

test('radius: rawan laka/macet/bencana 500 m, lainnya 300 m; bengkel tanpa suara', () => {
  for (const r of prepare(data).rows) {
    assert.equal(r.trigger_radius, RAWAN.includes(r.category) ? 500 : 300, r.title)
    assert.equal(r.announce, r.category !== 'Bengkel', r.title)
  }
})

test('prepare: kategori tak dikenal, koordinat salah, dan judul kembar ditolak', () => {
  const base = { category: 'SPBU', title: 'A', lat: -5.3, lng: 104.9 }
  assert.equal(prepare([{ ...base, category: 'Lain' }]).errors.length, 1)
  assert.equal(prepare([{ ...base, lat: 99 }]).errors.length, 1)
  assert.equal(prepare([base, { ...base, title: 'a' }]).errors.length, 1)
  assert.equal(prepare([base]).errors.length, 0)
})
