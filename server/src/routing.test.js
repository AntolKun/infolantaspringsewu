import test from 'node:test'
import assert from 'node:assert/strict'
import { decodePolyline, instruksi, jarak, rapikan, sambung, ucapan } from './routing.js'
import { parseAlt, parseCorridor, parseGeometry, parseRoute, parseStatus } from './validate.js'

// Pembuat polyline sederhana untuk uji bolak-balik (encode lalu decode harus kembali ke titik semula).
function encode(points, precision = 6) {
  const f = 10 ** precision
  let prevLat = 0, prevLng = 0, out = ''
  const chunk = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1
    let s = ''
    while (n >= 0x20) { s += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5 }
    return s + String.fromCharCode(n + 63)
  }
  for (const [lat, lng] of points) {
    const la = Math.round(lat * f), ln = Math.round(lng * f)
    out += chunk(la - prevLat) + chunk(ln - prevLng)
    prevLat = la; prevLng = ln
  }
  return out
}

test('decodePolyline: bolak-balik di wilayah Lampung (lat negatif, lng > 100)', () => {
  const pts = [[-5.358512, 104.973988], [-5.35861, 104.97412], [-5.36, 104.98], [-5.4, 105.1]]
  const back = decodePolyline(encode(pts))
  assert.equal(back.length, pts.length)
  back.forEach(([la, ln], i) => {
    assert.ok(Math.abs(la - pts[i][0]) < 1e-6 && Math.abs(ln - pts[i][1]) < 1e-6)
  })
})

test('instruksi bahasa Indonesia', () => {
  assert.equal(instruksi({ type: 10, street_names: ['Jalan Veteran'] }), 'Belok kanan ke Jalan Veteran')
  assert.equal(instruksi({ type: 15 }), 'Belok kiri') // tanpa nama jalan
  assert.equal(instruksi({ type: 1, bearing_after: 267, street_names: ['Jalan Sudirman'] }), 'Mulai berkendara ke arah barat di Jalan Sudirman')
  assert.equal(instruksi({ type: 1, bearing_after: 350 }), 'Mulai berkendara ke arah utara') // 350° dibulatkan ke utara
  assert.equal(instruksi({ type: 26, roundabout_exit_count: 2 }), 'Masuk bundaran, ambil jalan keluar ke-2')
  assert.equal(instruksi({ type: 4 }), 'Anda telah tiba di tujuan')
  assert.equal(instruksi({ type: 28, street_names: ['Merak - Bakauheni'] }), 'Naik kapal feri Merak - Bakauheni')
  assert.equal(instruksi({ type: 999, street_names: ['Jalan X'] }), 'Lanjutkan di Jalan X') // kode tak dikenal tidak membuat error
})

test('ucapan: singkatan nama jalan diperluas agar terbaca benar', () => {
  assert.equal(ucapan('Belok kanan ke Jalan Kh. Dewantara'), 'Belok kanan ke Jalan Kiai Haji Dewantara')
  assert.equal(ucapan('Belok kiri ke Jl. Jend. Sudirman'), 'Belok kiri ke Jalan Jenderal Sudirman')
  assert.equal(ucapan('Belok kiri ke Jalan Ahmad Yani'), 'Belok kiri ke Jalan Ahmad Yani') // tidak berubah
})

test('rapikan: langkah "tetap di jalur" yang pendek dibuang, belokan nyata tidak', () => {
  const s = (type, distance) => ({ type, distance })
  const out = rapikan([s(1, 30), s(10, 400), s(24, 8), s(23, 50), s(24, 300), s(15, 20), s(4, 0)])
  assert.deepEqual(out.map((x) => x.type), [1, 10, 24, 15, 4]) // 24/8 m dan 23/50 m hilang; 24/300 m tetap
})

test('parseRoute: garis yang harus dilalui (along) opsional dan harus sah', () => {
  const base = { from: { lat: -5.36, lng: 104.97 }, to: { lat: -5.43, lng: 105.26 } }
  const along = [[-5.4, 105.1], [-5.41, 105.12]]
  assert.deepEqual(parseRoute({ ...base, along }).value.along, along)
  assert.equal(parseRoute(base).value.along, null) // opsional
  assert.ok(parseRoute({ ...base, along: [[-5.4, 105.1]] }).error) // minimal 2 titik
  assert.ok(parseRoute({ ...base, along: [[-5.4, 105.1], [-6.2, 106.8]] }).error) // di luar wilayah
})

test('jarak dan sambung: titik kembar di sambungan dibuang', () => {
  assert.ok(Math.abs(jarak([0, 0], [0.001, 0]) - 111.2) < 1)
  // sambungan yang sama persis (…0.001 | 0.001…) dan yang hampir sama (…0.002 | 0.00200001…) hanya dipakai sekali
  const out = sambung([[0, 0], [0, 0.001]], [[0, 0.001], [0, 0.002]], [[0, 0.00200001], [0, 0.003]])
  assert.deepEqual(out, [[0, 0], [0, 0.001], [0, 0.002], [0, 0.003]])
})

test('parseGeometry: titik di dalam wilayah, dibulatkan 6 desimal', () => {
  assert.deepEqual(parseGeometry([[-5.3585123456, 104.97], [-5.36, 104.98]]).value, [[-5.358512, 104.97], [-5.36, 104.98]])
  assert.ok(parseGeometry([[-5.36, 104.97]]).error) // minimal 2 titik
  assert.ok(parseGeometry([[-5.36, 104.97], [-6.2, 106.8]]).error) // Jakarta
  assert.ok(parseGeometry('bukan array').error)
  assert.ok(parseGeometry([[-5.36, 104.97], ['x', 'y']]).error)
})

test('parseCorridor / parseAlt', () => {
  const g = [[-5.36, 104.97], [-5.37, 104.98]]
  assert.ok(parseCorridor({ name: 'Jl. Ahmad Yani', geometry: g }).value.active) // aktif secara default
  assert.ok(parseCorridor({ name: '  ', geometry: g }).error)
  assert.ok(parseAlt({ name: 'Lewat Gading Rejo', geometry: g, active: false }).value.active === false)
})

test('parseStatus: status, catatan, dan lama berlaku', () => {
  assert.deepEqual(parseStatus({ status: 'macet', note: 'Ada kecelakaan', hours: 3 }).value, { status: 'macet', note: 'Ada kecelakaan', hours: 3 })
  assert.equal(parseStatus({ status: 'tutup' }).value.hours, null) // tanpa hours = sampai diubah
  assert.equal(parseStatus({ status: 'lancar', hours: 5 }).value.hours, null) // lancar tidak punya batas waktu
  assert.ok(parseStatus({ status: 'kacau' }).error)
  assert.ok(parseStatus({ status: 'macet', hours: 100 }).error)
  assert.ok(parseStatus({ status: 'macet', hours: 1.5 }).error)
  assert.ok(parseStatus({ status: 'macet', note: 'x'.repeat(201) }).error)
})

test('parseRoute: hanya di dalam wilayah layanan', () => {
  const ok = { from: { lat: -5.36, lng: 104.97 }, to: { lat: -5.43, lng: 105.26 } }
  assert.ok(parseRoute(ok).value)
  assert.ok(parseRoute({ ...ok, to: { lat: -6.2, lng: 106.8 } }).error) // Jakarta
  assert.ok(parseRoute({ ...ok, from: null }).error)
  assert.ok(parseRoute({ ...ok, from: { lat: 'x', lng: 104 } }).error)
})
