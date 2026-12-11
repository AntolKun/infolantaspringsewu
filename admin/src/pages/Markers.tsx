import { useCallback, useEffect, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { api, type Category, type Img, type Marker, type MarkerInput } from '../api'
import AppMap from '../AppMap'
import MarkerForm from '../MarkerForm'
import { useSettings } from '../settings'
import type { FlyTarget } from '../mapTypes'

type Draft = { id?: number; data: MarkerInput; images: Img[] }

export default function Markers() {
  const { settings } = useSettings()
  const [markers, setMarkers] = useState<Marker[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [fly, setFly] = useState<FlyTarget | null>(null)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState(0)
  const [error, setError] = useState('')

  const load = useCallback(
    () => api.markers().then(setMarkers).catch((e) => setError(e.message)),
    [],
  )

  useEffect(() => {
    api.categories().then(setCategories).catch((e) => setError(e.message))
    load()
  }, [load])

  const close = () => { setDraft(null); load() }

  const startNew = () => {
    const c = categories[0]
    if (!c) return
    const data = {
      category_id: c.id, title: '', description: '', lat: settings.center_lat, lng: settings.center_lng,
      trigger_radius: 300, voice_text: '', active: true, announce: true,
    }
    setDraft({ data, images: [] })
    setFly({ lat: data.lat, lng: data.lng, key: `new-${Date.now()}` })
  }

  const edit = (m: Marker) => {
    if (draft) return // selesaikan atau batalkan dulu form yang terbuka
    const { id, images, color: _c, icon: _i, category_name: _n, updated_at: _u, ...data } = m
    setDraft({ id, data, images })
    setFly({ lat: m.lat, lng: m.lng, key: `m-${id}-${Date.now()}` })
  }

  const move = (p: { lat: number; lng: number }) =>
    setDraft((d) => d && { ...d, data: { ...d.data, lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) } })

  const shown = markers.filter(
    (m) => (!cat || m.category_id === cat) && m.title.toLowerCase().includes(q.toLowerCase()),
  )
  const dc = draft && categories.find((c) => c.id === draft.data.category_id)
  const pin = draft && dc && !Number.isNaN(draft.data.lat) && !Number.isNaN(draft.data.lng)
    ? { lat: draft.data.lat, lng: draft.data.lng, radius: Math.max(draft.data.trigger_radius || 0, 0), color: dc.color, icon: dc.icon }
    : null

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <section className="flex h-1/2 w-full flex-col bg-white lg:h-full lg:w-[26rem] lg:shrink-0 lg:border-r lg:border-gray-200">
        {draft ? (
          <MarkerForm
            key={draft.id ?? 'new'}
            id={draft.id}
            data={draft.data}
            images={draft.images}
            categories={categories}
            onChange={(data) => setDraft({ ...draft, data })}
            onLocate={(lat, lng) => setFly({ lat, lng, key: `loc-${Date.now()}` })}
            onSaved={(m) => { setFly({ lat: m.lat, lng: m.lng, key: `s-${m.id}-${Date.now()}` }); close() }}
            onCancel={close}
            onDeleted={close}
          />
        ) : (
          <>
            <div className="space-y-3 border-b border-gray-200 p-4">
              <div className="flex items-center justify-between">
                <h1 className="flex items-center gap-2 text-base font-semibold text-gray-900">
                  Daftar Marker <span className="badge badge-gray">{shown.length}</span>
                </h1>
                <button onClick={startNew} disabled={!categories.length} className="btn btn-primary btn-sm"><Plus size={14} /> Tambah</button>
              </div>
              <div className="relative">
                <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-gray-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari judul…" className="input pl-9" />
              </div>
              <select value={cat} onChange={(e) => setCat(Number(e.target.value))} className="input">
                <option value={0}>Semua kategori</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
              </select>
            </div>
            {error && <p className="m-4 rounded-md bg-danger-light p-3 text-sm text-danger">Gagal memuat: {error}</p>}
            <ul className="flex-1 divide-y divide-dashed divide-gray-300 overflow-y-auto">
              {shown.map((m) => (
                <li key={m.id}>
                  <button onClick={() => edit(m)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-100">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg" style={{ background: m.color }}>{m.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">{m.title}</span>
                      <span className="block truncate text-xs text-gray-500">
                        {m.category_name} · {m.trigger_radius} m{m.images.length ? ` · ${m.images.length} foto` : ''}
                      </span>
                    </span>
                    {!m.active && <span className="badge badge-gray">Nonaktif</span>}
                  </button>
                </li>
              ))}
              {!shown.length && !error && <li className="p-6 text-center text-sm text-gray-500">Belum ada marker.</li>}
            </ul>
          </>
        )}
      </section>

      <div className="h-1/2 min-w-0 flex-1 lg:h-full">
        <AppMap
          markers={markers.filter((m) => m.id !== draft?.id)}
          draft={pin}
          flyTo={fly}
          onPick={edit}
          onMapClick={draft ? move : undefined}
          onDraftMove={move}
        />
      </div>
    </div>
  )
}
