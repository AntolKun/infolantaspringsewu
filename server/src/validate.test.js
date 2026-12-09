import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMarker, parseCategory, parseSettings } from './validate.js'

const ok = { title: ' Pos Pringsewu ', category_id: 3, lat: -5.36, lng: 104.97 }

test('valid marker: default radius 100, trim judul', () => {
  const { value } = parseMarker(ok)
  assert.equal(value.title, 'Pos Pringsewu')
  assert.equal(value.trigger_radius, 100)
  assert.equal(value.active, true)
})

test('marker tidak valid ditolak', () => {
  assert.ok(parseMarker({ ...ok, title: '  ' }).error)
  assert.ok(parseMarker({ ...ok, lat: 200 }).error)
  assert.ok(parseMarker({ ...ok, lat: 'abc' }).error)
  assert.ok(parseMarker({ ...ok, trigger_radius: 5 }).error)
  assert.ok(parseMarker({ ...ok, category_id: undefined }).error)
})

test('kategori', () => {
  assert.ok(parseCategory({ name: 'Pos', color: '#2563eb', icon: '👮' }).value)
  assert.ok(parseCategory({ name: '', color: '#2563eb', icon: '👮' }).error)
  assert.ok(parseCategory({ name: 'Pos', color: 'red', icon: '👮' }).error) // hanya hex 6 digit
  assert.ok(parseCategory({ name: 'Pos', color: '#2563eb', icon: '' }).error)
})

const settings = {
  map_provider: 'leaflet', basemap: 'local', google_maps_key: '', zoom: 13, center_lat: -5.35, center_lng: 104.97,
  tile_url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
}

test('pengaturan peta', () => {
  assert.ok(parseSettings(settings).value)
  assert.ok(parseSettings({ ...settings, map_provider: 'google' }).error) // google wajib punya key
  assert.ok(parseSettings({ ...settings, map_provider: 'google', google_maps_key: 'AIzaSyA-1234567890abcdef' }).value)
  assert.ok(parseSettings({ ...settings, map_provider: 'bing' }).error)
  assert.ok(parseSettings({ ...settings, basemap: 'raster' }).value)
  assert.ok(parseSettings({ ...settings, basemap: 'bing' }).error)
  assert.ok(parseSettings({ ...settings, tile_url: 'http://x/{z}/{x}/{y}.png' }).error) // harus https
  assert.ok(parseSettings({ ...settings, tile_url: 'https://x/tile.png' }).error) // harus ada {z}{x}{y}
  assert.ok(parseSettings({ ...settings, zoom: 30 }).error)
  assert.ok(parseSettings({ ...settings, google_maps_key: 'a"><script>' }).error)
})

test('pengaturan peta Mapbox: hanya token publik, gaya berbentuk pengguna/gaya', () => {
  const pk = 'pk.eyJ1IjoidGVzdCIsImEiOiJhYmNkZWZnaGlqayJ9.abcdefghij1234567890'
  assert.ok(parseSettings({ ...settings, basemap: 'mapbox' }).error) // wajib punya token
  const ok = parseSettings({ ...settings, basemap: 'mapbox', mapbox_token: pk })
  assert.ok(ok.value)
  assert.equal(ok.value.mapbox_style, 'mapbox/streets-v12') // bawaan bila kosong
  assert.ok(parseSettings({ ...settings, basemap: 'mapbox', mapbox_token: pk, mapbox_style: 'mapbox/satellite-streets-v12' }).value)
  assert.match(parseSettings({ ...settings, basemap: 'mapbox', mapbox_token: 'sk.abc.def' }).error, /rahasia/) // token rahasia ditolak
  assert.ok(parseSettings({ ...settings, basemap: 'mapbox', mapbox_token: 'bukan-token' }).error)
  assert.ok(parseSettings({ ...settings, basemap: 'mapbox', mapbox_token: pk, mapbox_style: '../x?y=1' }).error)
  assert.ok(parseSettings({ ...settings, basemap: 'local', mapbox_token: pk }).value) // token boleh tersimpan walau belum dipakai
})
