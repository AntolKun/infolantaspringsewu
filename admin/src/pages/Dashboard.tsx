import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, EyeOff, MapPin, Plus, Volume2, type LucideIcon } from 'lucide-react'
import { api, type Category, type Marker } from '../api'
import { Page } from '../Layout'
import { useSettings } from '../settings'

function Stat({ label, value, icon: Icon, tone }: { label: string; value: number; icon: LucideIcon; tone: string }) {
  return (
    <div className="card flex items-center gap-4 p-5">
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-lg ${tone}`}><Icon size={22} /></span>
      <div>
        <div className="text-2xl leading-none font-semibold text-gray-900">{value}</div>
        <div className="mt-1.5 text-sm text-gray-500">{label}</div>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { settings } = useSettings()
  const [markers, setMarkers] = useState<Marker[]>([])
  const [cats, setCats] = useState<Category[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([api.markers(), api.categories()])
      .then(([m, c]) => { setMarkers(m); setCats(c) })
      .catch((e) => setError(e.message))
  }, [])

  const active = markers.filter((m) => m.active).length
  const withVoice = markers.filter((m) => m.voice_text).length
  const perCat = cats.map((c) => ({ ...c, n: markers.filter((m) => m.category_id === c.id).length }))
  const max = Math.max(1, ...perCat.map((c) => c.n))
  const latest = [...markers].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 5)

  return (
    <Page
      title="Dashboard"
      subtitle="Ringkasan data peta Operasi Lilin"
      actions={<Link to="/marker" className="btn btn-primary"><Plus size={16} /> Kelola Marker</Link>}
    >
      {error && <p className="mb-4 rounded-md bg-danger-light p-3 text-sm text-danger">Gagal memuat: {error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total marker" value={markers.length} icon={MapPin} tone="bg-primary-light text-primary" />
        <Stat label="Marker aktif" value={active} icon={CheckCircle2} tone="bg-success-light text-success-text" />
        <Stat label="Nonaktif" value={markers.length - active} icon={EyeOff} tone="bg-gray-200 text-gray-600" />
        <Stat label="Punya suara" value={withVoice} icon={Volume2} tone="bg-info-light text-info" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card">
          <div className="card-header"><h2 className="card-title">Marker per kategori</h2></div>
          <ul className="space-y-4 p-6">
            {perCat.map((c) => (
              <li key={c.id}>
                <div className="mb-1.5 flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 font-medium text-gray-800">
                    <span className="grid h-6 w-6 place-items-center rounded-md text-xs" style={{ background: c.color }}>{c.icon}</span>
                    {c.name}
                  </span>
                  <span className="font-semibold text-gray-900 tabular-nums">{c.n}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">
                  <div className="h-full rounded-full" style={{ width: `${(c.n / max) * 100}%`, background: c.color }} />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Terakhir diperbarui</h2>
            <Link to="/marker" className="text-sm font-medium text-primary hover:underline">Lihat semua</Link>
          </div>
          {latest.length === 0 && <p className="p-6 text-sm text-gray-500">Belum ada marker.</p>}
          <ul className="divide-y divide-dashed divide-gray-300">
            {latest.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-6 py-3.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg" style={{ background: m.color }}>{m.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-gray-900">{m.title}</span>
                  <span className="block text-xs text-gray-500">{m.category_name} · {new Date(m.updated_at).toLocaleString('id-ID')}</span>
                </span>
                <span className={`badge ${m.active ? 'badge-success' : 'badge-gray'}`}>{m.active ? 'Aktif' : 'Nonaktif'}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card mt-6 flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-sm">
        <span className="text-gray-600">
          Peta yang dipakai:{' '}
          <span className="badge badge-primary">{settings.map_provider === 'google' ? 'Google Maps' : 'Leaflet (OpenStreetMap)'}</span>
        </span>
        <Link to="/pengaturan" className="font-medium text-primary hover:underline">Ubah di Pengaturan →</Link>
      </section>
    </Page>
  )
}
