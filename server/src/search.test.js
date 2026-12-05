import test from 'node:test'
import assert from 'node:assert/strict'
import { dedupe, missKey, toPlace } from './search.js'

test('missKey: dibakukan, dan yang terlalu pendek diabaikan', () => {
  assert.equal(missKey('  Katedral   Kristus RAJA '), 'katedral kristus raja')
  assert.equal(missKey('ab'), null)
  assert.equal(missKey('x'.repeat(81)), null)
  assert.equal(missKey(undefined), null)
})

const feature = (props, coords = [104.97, -5.36]) => ({ properties: props, geometry: { coordinates: coords } })

test('toPlace: tempat dengan alamat', () => {
  const p = toPlace(feature({ name: 'RSUD Pringsewu', street: 'Jalan Pring Sewu', district: 'Fajar Agung', city: 'Pringsewu', state: 'Lampung', osm_key: 'amenity', osm_value: 'hospital' }))
  assert.equal(p.label, 'RSUD Pringsewu')
  assert.equal(p.sub, 'Jalan Pring Sewu, Fajar Agung, Pringsewu')
  assert.equal(p.kind, 'tempat')
  assert.equal(p.lat, -5.36) // koordinat Photon [lng, lat] dibalik dengan benar
  assert.equal(p.lng, 104.97)
})

test('toPlace: jenis jalan dan wilayah, dan fallback ke provinsi', () => {
  assert.equal(toPlace(feature({ name: 'Jalan Ahmad Yani', osm_key: 'highway', osm_value: 'trunk', city: 'Pringsewu' })).kind, 'jalan')
  const w = toPlace(feature({ name: 'Pringsewu', osm_key: 'boundary', state: 'Lampung' }))
  assert.equal(w.kind, 'wilayah')
  assert.equal(w.sub, 'Lampung')
})

test('toPlace: tanpa nama atau tanpa koordinat dibuang', () => {
  assert.equal(toPlace(feature({ osm_key: 'building' })), null)
  assert.equal(toPlace({ properties: { name: 'X' }, geometry: {} }), null)
})

test('dedupe: hasil kembar dibuang, yang beda lokasi teks dipertahankan', () => {
  const r = (label, sub) => ({ label, sub })
  const out = dedupe([r('Jalan Tol', 'Bumiagung'), r('Jalan Tol', 'Bumiagung'), r('Jalan Tol', 'Fajar Baru')])
  assert.equal(out.length, 2)
})
