import { useEffect, useState } from 'react'
import { api, type Settings, type TrafficAuto } from '../api'
import { Page } from '../Layout'
import { useSettings } from '../settings'

type Msg = { ok: boolean; text: string } | null
const Alert = ({ msg }: { msg: Msg }) =>
  msg && <p className={`rounded-md p-3 text-sm ${msg.ok ? 'bg-success-light text-success-text' : 'bg-danger-light text-danger'}`}>{msg.text}</p>

function Provider({ id, title, desc, checked, onPick }: {
  id: Settings['map_provider']; title: string; desc: string; checked: boolean; onPick: (p: Settings['map_provider']) => void
}) {
  return (
    <label className={`flex cursor-pointer gap-3 rounded-lg border border-dashed p-4 transition-colors ${checked ? 'border-primary bg-primary-light' : 'border-gray-300 hover:bg-gray-100'}`}>
      <input type="radio" name="provider" checked={checked} onChange={() => onPick(id)} className="mt-1 accent-primary" />
      <span>
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        <span className="mt-0.5 block text-xs text-gray-600">{desc}</span>
      </span>
    </label>
  )
}

function MapSettings() {
  const { settings, setSettings } = useSettings()
  const [f, setF] = useState(settings)
  const [msg, setMsg] = useState<Msg>(null)
  const [busy, setBusy] = useState(false)
  const [usage, setUsage] = useState<TrafficAuto | null>(null)
  useEffect(() => { api.trafficAuto().then(setUsage).catch(() => {}) }, [])
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setF({ ...f, [k]: v })

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      const saved = await api.saveSettings(f)
      // skrip Google hanya dimuat sekali per halaman, jadi key baru butuh muat ulang
      if (saved.google_maps_key !== settings.google_maps_key && typeof google !== 'undefined') return location.reload()
      setSettings(saved)
      setF(saved)
      setMsg({ ok: true, text: 'Pengaturan tersimpan. Peta sudah memakai pengaturan baru.' })
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="card">
      <div className="card-header"><h2 className="card-title">Peta</h2></div>
      <div className="card-body space-y-6">
        <div>
          <label className="label">Provider peta</label>
          <div className="grid gap-3 md:grid-cols-2">
            <Provider id="leaflet" title="Leaflet (OpenStreetMap)" desc="Gratis, tanpa API key. Tile bisa diganti (MapTiler, Stadia, atau server sendiri)."
              checked={f.map_provider === 'leaflet'} onPick={(p) => set('map_provider', p)} />
            <Provider id="google" title="Google Maps" desc="Tampilan Google. Butuh API key dan penagihan aktif di Google Cloud."
              checked={f.map_provider === 'google'} onPick={(p) => set('map_provider', p)} />
          </div>
        </div>

        {f.map_provider === 'google' ? (
          <div>
            <label className="label">Google Maps API key</label>
            <input className="input" value={f.google_maps_key} onChange={(e) => set('google_maps_key', e.target.value)} placeholder="AIza…" autoComplete="off" />
            <p className="hint">
              Aktifkan <b>Maps JavaScript API</b> dan batasi key hanya untuk domain aplikasi ini (HTTP referrer). Key ini terlihat oleh pengunjung, jadi pembatasan itu wajib.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="label">Sumber peta</label>
              <div className="grid gap-3 md:grid-cols-2">
                <label className={`flex cursor-pointer gap-3 rounded-lg border border-dashed p-4 ${f.basemap === 'local' ? 'border-primary bg-primary-light' : 'border-gray-300 hover:bg-gray-100'}`}>
                  <input type="radio" name="basemap" checked={f.basemap === 'local'} onChange={() => set('basemap', 'local')} className="mt-1 accent-primary" />
                  <span>
                    <span className="block text-sm font-semibold text-gray-900">Peta lokal Lampung (disarankan)</span>
                    <span className="mt-0.5 block text-xs text-gray-600">Dari file di server sendiri. Tanpa biaya dan kuota, tidak bergantung pihak luar.</span>
                  </span>
                </label>
                <label className={`flex cursor-pointer gap-3 rounded-lg border border-dashed p-4 ${f.basemap === 'raster' ? 'border-primary bg-primary-light' : 'border-gray-300 hover:bg-gray-100'}`}>
                  <input type="radio" name="basemap" checked={f.basemap === 'raster'} onChange={() => set('basemap', 'raster')} className="mt-1 accent-primary" />
                  <span>
                    <span className="block text-sm font-semibold text-gray-900">Server tile (URL)</span>
                    <span className="mt-0.5 block text-xs text-gray-600">OpenStreetMap, MapTiler, Stadia, atau tile server lain.</span>
                  </span>
                </label>
              </div>
            </div>
            <label className={`flex cursor-pointer gap-3 rounded-lg border border-dashed p-4 ${f.basemap === 'mapbox' ? 'border-primary bg-primary-light' : 'border-gray-300 hover:bg-gray-100'}`}>
              <input type="radio" name="basemap" checked={f.basemap === 'mapbox'} onChange={() => set('basemap', 'mapbox')} className="mt-1 accent-primary" />
              <span>
                <span className="block text-sm font-semibold text-gray-900">Mapbox</span>
                <span className="mt-0.5 block text-xs text-gray-600">Gaya peta Mapbox (jalan, satelit, dll). Butuh token publik; ada kuota gratis bulanan, lebih dari itu berbayar.</span>
              </span>
            </label>
            {f.basemap === 'mapbox' && (
              <div className="space-y-3">
                <div>
                  <label className="label">Token publik Mapbox</label>
                  <input className="input" value={f.mapbox_token} onChange={(e) => set('mapbox_token', e.target.value.trim())} placeholder="pk.eyJ…" autoComplete="off" />
                  <p className="hint">
                    Pakai token <b>publik</b> (awalan <code>pk.</code>), bukan <code>sk.</code>. Token ini terlihat oleh pengunjung, jadi batasi di akun Mapbox hanya untuk domain aplikasi ini (URL restrictions).
                  </p>
                </div>
                <div>
                  <label className="label">Gaya peta</label>
                  <select className="input" value={['mapbox/streets-v12', 'mapbox/outdoors-v12', 'mapbox/light-v11', 'mapbox/satellite-streets-v12'].includes(f.mapbox_style) ? f.mapbox_style : 'custom'}
                    onChange={(e) => set('mapbox_style', e.target.value === 'custom' ? '' : e.target.value)}>
                    <option value="mapbox/streets-v12">Jalan (streets)</option>
                    <option value="mapbox/outdoors-v12">Luar ruang (outdoors)</option>
                    <option value="mapbox/light-v11">Terang (light)</option>
                    <option value="mapbox/satellite-streets-v12">Satelit + jalan</option>
                    <option value="custom">Gaya sendiri (ketik di bawah)</option>
                  </select>
                  <input className="input mt-2" value={f.mapbox_style} onChange={(e) => set('mapbox_style', e.target.value.trim())} placeholder="pengguna/id-gaya" />
                </div>
              </div>
            )}
            {f.basemap === 'raster' && (
              <div>
                <label className="label">Tile URL</label>
                <input className="input" value={f.tile_url} onChange={(e) => set('tile_url', e.target.value)} />
                <p className="hint">
                  Harus memuat <code>{'{z}'}</code>, <code>{'{x}'}</code>, <code>{'{y}'}</code>. Server OSM publik hanya untuk pengembangan, jangan dipakai saat operasi berjalan.
                </p>
              </div>
            )}
          </div>
        )}

        <div>
          <label className="label">Tampilan awal peta</label>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><span className="hint mt-0 mb-1 block">Latitude pusat</span>
              <input className="input" type="number" step="any" value={f.center_lat} onChange={(e) => set('center_lat', Number(e.target.value))} required /></div>
            <div><span className="hint mt-0 mb-1 block">Longitude pusat</span>
              <input className="input" type="number" step="any" value={f.center_lng} onChange={(e) => set('center_lng', Number(e.target.value))} required /></div>
            <div><span className="hint mt-0 mb-1 block">Zoom (5–18)</span>
              <input className="input" type="number" min={5} max={18} value={f.zoom} onChange={(e) => set('zoom', Number(e.target.value))} required /></div>
          </div>
        </div>

        <div>
          <label className="label">Lapisan lalu lintas (uji coba)</label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-dashed border-gray-300 p-4 hover:bg-gray-100">
            <input type="checkbox" className="mt-1 accent-primary" checked={f.traffic_layer === 'on'}
              onChange={(e) => set('traffic_layer', e.target.checked ? 'on' : 'off')} />
            <span>
              <span className="block text-sm font-semibold text-gray-900">Sediakan tombol "Lalu lintas" di peta pengguna</span>
              <span className="mt-0.5 block text-xs text-gray-600">
                Tombol mati secara bawaan; warna hijau/kuning/merah dari TomTom baru diminta setelah pengguna menyalakannya.
                Hanya wilayah Lampung (zoom 9–16), disimpan 3 menit di server.
              </span>
            </span>
          </label>
          {usage?.tiles && (
            <p className={`hint ${usage.tiles.pausedUntil || usage.tiles.today >= usage.tiles.dailyCap ? 'text-danger' : ''}`}>
              Tile TomTom hari ini: {usage.tiles.today.toLocaleString('id-ID')} dari batas {usage.tiles.dailyCap.toLocaleString('id-ID')}
              {usage.tiles.pausedUntil ? ' · dijeda sementara karena TomTom membatasi permintaan' : usage.tiles.today >= usage.tiles.dailyCap ? ' · batas harian tercapai, layer dijeda sampai besok' : ''}.
            </p>
          )}
          {f.traffic_layer === 'on' && !settings.traffic_ready && (
            <p className="hint text-danger">Server belum punya key TomTom (TOMTOM_KEY), jadi lapisan ini belum tampil.</p>
          )}
        </div>

        <div>
          <label className="label">Pencarian tempat</label>
          <div className="grid gap-3 md:grid-cols-2">
            <label className={`flex cursor-pointer gap-3 rounded-lg border border-dashed p-4 ${f.search_provider === 'photon' ? 'border-primary bg-primary-light' : 'border-gray-300 hover:bg-gray-100'}`}>
              <input type="radio" name="search" checked={f.search_provider === 'photon'} onChange={() => set('search_provider', 'photon')} className="mt-1 accent-primary" />
              <span>
                <span className="block text-sm font-semibold text-gray-900">Photon (OpenStreetMap)</span>
                <span className="mt-0.5 block text-xs text-gray-600">Gratis, tanpa kuota. Server publiknya kadang padam, dan tempat yang tidak ada di OSM tidak ketemu.</span>
              </span>
            </label>
            <label className={`flex cursor-pointer gap-3 rounded-lg border border-dashed p-4 ${f.search_provider === 'tomtom' ? 'border-primary bg-primary-light' : 'border-gray-300 hover:bg-gray-100'}`}>
              <input type="radio" name="search" checked={f.search_provider === 'tomtom'} onChange={() => set('search_provider', 'tomtom')} className="mt-1 accent-primary" />
              <span>
                <span className="block text-sm font-semibold text-gray-900">TomTom Search</span>
                <span className="mt-0.5 block text-xs text-gray-600">Hasil lebih lengkap (gereja, masjid, tempat usaha). Memakai kuota harian dan butuh key TomTom di server.</span>
              </span>
            </label>
          </div>
          <p className="hint">
            Bila penyedia yang dipilih gagal, server otomatis mencoba yang lain supaya pencarian tidak mati. Hasil disimpan 10 menit untuk menghemat kuota.
          </p>
          {f.search_provider === 'tomtom' && !settings.traffic_ready && (
            <p className="hint text-danger">Server belum punya key TomTom (TOMTOM_KEY), jadi pencarian tetap memakai Photon.</p>
          )}
          {usage?.search && (
            <p className={`hint ${usage.search.today >= usage.search.dailyCap ? 'text-danger' : ''}`}>
              Pencarian TomTom hari ini: {usage.search.today.toLocaleString('id-ID')} dari batas {usage.search.dailyCap.toLocaleString('id-ID')}
              {usage.search.today >= usage.search.dailyCap ? ' · batas tercapai, sementara memakai Photon' : ''}.
            </p>
          )}
        </div>

        <div>
          <label className="label">Status jalan otomatis (TomTom)</label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-dashed border-gray-300 p-4 hover:bg-gray-100">
            <input type="checkbox" className="mt-1 accent-primary" checked={f.traffic_auto === 'on'}
              onChange={(e) => set('traffic_auto', e.target.checked ? 'on' : 'off')} />
            <span>
              <span className="block text-sm font-semibold text-gray-900">Isi status padat/macet koridor dan jalur alternatif secara otomatis</span>
              <span className="mt-0.5 block text-xs text-gray-600">
                Server membaca kecepatan TomTom di beberapa titik tiap koridor (±tiap 10 menit). Status manual yang masih berlaku selalu menang.
                Ruas tanpa data segar ditampilkan "belum dipantau", bukan "lancar". Penutupan jalan tetap perlu ditandai petugas.
              </span>
            </span>
          </label>
          {f.traffic_auto === 'on' && !settings.traffic_ready && (
            <p className="hint text-danger">Server belum punya key TomTom (TOMTOM_KEY), jadi status otomatis belum jalan.</p>
          )}
        </div>

        <Alert msg={msg} />
      </div>
      <div className="flex justify-end border-t border-gray-200 px-6 py-4">
        <button disabled={busy} className="btn btn-primary">{busy ? 'Menyimpan…' : 'Simpan Pengaturan'}</button>
      </div>
    </form>
  )
}

function PasswordForm() {
  const [cur, setCur] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [msg, setMsg] = useState<Msg>(null)
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (next !== again) return setMsg({ ok: false, text: 'Konfirmasi password tidak sama' })
    setBusy(true)
    setMsg(null)
    try {
      await api.changePassword(cur, next)
      setCur(''); setNext(''); setAgain('')
      setMsg({ ok: true, text: 'Password berhasil diganti.' })
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="card">
      <div className="card-header"><h2 className="card-title">Ganti Password</h2></div>
      <div className="card-body space-y-4">
        <div className="max-w-sm">
          <label className="label">Password saat ini</label>
          <input className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" required />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="label">Password baru (min. 8 karakter)</label>
            <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required />
          </div>
          <div>
            <label className="label">Ulangi password baru</label>
            <input className="input" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required />
          </div>
        </div>
        <Alert msg={msg} />
      </div>
      <div className="flex justify-end border-t border-gray-200 px-6 py-4">
        <button disabled={busy} className="btn btn-light">{busy ? 'Menyimpan…' : 'Ganti Password'}</button>
      </div>
    </form>
  )
}

export default function SettingsPage() {
  return (
    <Page title="Pengaturan" subtitle="Provider peta, tampilan awal, dan akun">
      <div className="space-y-6">
        <MapSettings />
        <PasswordForm />
      </div>
    </Page>
  )
}
