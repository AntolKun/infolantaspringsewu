import test from 'node:test'
import assert from 'node:assert/strict'
import { dedupe, missKey, toPlace, toPlaceTomTom, searchPlaces } from './search.js'

test('toPlaceTomTom: tempat (POI) dan jalan; di luar Lampung boleh, tanpa posisi dibuang', () => {
  const poi = toPlaceTomTom({
    type: 'POI', poi: { name: 'Gereja Katedral Kristus Raja' },
    address: { streetName: 'Jalan Kartini', municipality: 'Bandar Lampung', municipalitySubdivision: 'Tanjung Karang', countrySubdivision: 'Lampung' },
    position: { lat: -5.4296, lon: 105.2597 },
  })
  assert.equal(poi?.label, 'Gereja Katedral Kristus Raja')
  assert.equal(poi?.kind, 'tempat')
  assert.match(poi?.sub ?? '', /Jalan Kartini/)
  const street = toPlaceTomTom({ type: 'Street', address: { streetName: 'Jalan Ahmad Yani', municipality: 'Pringsewu' }, position: { lat: -5.3562, lon: 104.976 } })
  assert.equal(street?.kind, 'jalan')
  assert.equal(street?.label, 'Jalan Ahmad Yani')
  assert.equal(toPlaceTomTom({ type: 'POI', poi: { name: 'Monas' }, address: {}, position: { lat: -6.17, lon: 106.82 } })?.label, 'Monas') // Jakarta: boleh
  assert.equal(toPlaceTomTom({ type: 'POI', poi: { name: 'X' }, address: {} }), null) // tanpa posisi
})

const photonOk = { features: [{ properties: { name: 'Dari Photon', osm_key: 'amenity' }, geometry: { coordinates: [104.97, -5.36] } }] }
const tomtomOk = { results: [{ type: 'POI', poi: { name: 'Dari TomTom' }, address: { municipality: 'Pringsewu' }, position: { lat: -5.36, lon: 104.97 } }] }
const fakeFetch = (log, { photon = 'ok', tomtom = 'ok' } = {}) => async (url) => {
  const host = new URL(url).host
  log.push(host)
  const mode = host.includes('tomtom') ? tomtom : photon
  if (mode === 'fail') return new Response('x', { status: 502 })
  return new Response(JSON.stringify(host.includes('tomtom') ? tomtomOk : photonOk))
}
const uniq = (() => { let n = 0; return () => `kata${++n}` })() // kata kunci unik supaya cache antar-tes tidak ikut campur

test('searchPlaces: penyedia dipilih admin, dan beralih ke yang lain bila gagal', async () => {
  let log = []
  let r = await searchPlaces(uniq(), null, { provider: 'photon', tomtomKey: 'k', fetchImpl: fakeFetch(log) })
  assert.equal(r[0].label, 'Dari Photon')
  assert.equal(log.length, 1)

  log = []
  r = await searchPlaces(uniq(), null, { provider: 'tomtom', tomtomKey: 'k', fetchImpl: fakeFetch(log) })
  assert.equal(r[0].label, 'Dari TomTom')
  assert.ok(log[0].includes('tomtom'))

  log = []
  r = await searchPlaces(uniq(), null, { provider: 'photon', tomtomKey: 'k', fetchImpl: fakeFetch(log, { photon: 'fail' }) })
  assert.equal(r[0].label, 'Dari TomTom') // Photon padam → cadangan TomTom

  log = []
  r = await searchPlaces(uniq(), null, { provider: 'tomtom', tomtomKey: 'k', fetchImpl: fakeFetch(log, { tomtom: 'fail' }) })
  assert.equal(r[0].label, 'Dari Photon') // TomTom gagal → Photon
})

test('searchPlaces: tanpa key atau kuota habis, TomTom tidak dipakai', async () => {
  let log = []
  let r = await searchPlaces(uniq(), null, { provider: 'tomtom', tomtomKey: '', fetchImpl: fakeFetch(log) })
  assert.equal(r[0].label, 'Dari Photon')
  assert.ok(!log.some((h) => h.includes('tomtom')))

  log = []
  r = await searchPlaces(uniq(), null, { provider: 'tomtom', tomtomKey: 'k', canUseTomTom: () => false, fetchImpl: fakeFetch(log) })
  assert.equal(r[0].label, 'Dari Photon')
  assert.ok(!log.some((h) => h.includes('tomtom')))

  // dua-duanya gagal: galat dilempar (aplikasi menampilkan mode terbatas)
  await assert.rejects(searchPlaces(uniq(), null, { provider: 'photon', tomtomKey: 'k', fetchImpl: fakeFetch([], { photon: 'fail', tomtom: 'fail' }) }))
})

test('searchPlaces: hasil sama disimpan sebentar, TomTom dihitung sekali', async () => {
  let calls = 0
  const q = uniq()
  const opts = { provider: 'tomtom', tomtomKey: 'k', onTomTomCall: () => calls++, fetchImpl: fakeFetch([]) }
  await searchPlaces(q, null, opts)
  await searchPlaces(q, null, opts)
  assert.equal(calls, 1)
})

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
