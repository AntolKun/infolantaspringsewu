import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Eraser, Pencil, Plus, Trash2, TriangleAlert, Undo2 } from 'lucide-react'
import { api, type Corridor, type Line, type Status } from '../api'
import CorridorMap, { STATUS_COLOR, type Fit } from '../CorridorMap'
import { fmtLength, length, overlapFraction } from '../geo'
import { useDrawing } from '../useDrawing'

type Form = { id?: number; name: string; description: string; active: boolean; geometry: Line }
type Mode = { t: 'list' } | { t: 'corridor'; form: Form } | { t: 'alt'; corridorId: number; form: Form }

const empty = (): Form => ({ name: '', description: '', active: true, geometry: [] })
const toForm = (c: { id: number; name: string; description: string; active: boolean; geometry: Line }): Form => ({
  id: c.id, name: c.name, description: c.description, active: c.active, geometry: c.geometry,
})
const LABEL: Record<Status, string> = { lancar: 'Lancar', padat: 'Padat', macet: 'Macet', tutup: 'Ditutup' }
const BADGE: Record<Status, string> = { lancar: 'badge-success', padat: 'badge-warning', macet: 'badge-danger', tutup: 'badge-gray' }

type Draw = ReturnType<typeof useDrawing>

function DrawBar({ draw, what, onFinish }: { draw: Draw; what: string; onFinish: () => void }) {
  return (
    <div className="space-y-3 rounded-lg border border-info/30 bg-info-light p-3">
      <p className="text-sm text-gray-800"><b>Menggambar {what}.</b> Klik peta untuk menambah titik, mulai dari satu ujung sampai ujung lainnya. Titik hijau = awal.</p>
      <label className="flex items-center gap-2 text-sm text-gray-800">
        <input type="checkbox" className="h-4 w-4 accent-info" checked={draw.snap} onChange={(e) => draw.setSnap(e.target.checked)} />
        Ikuti jalan otomatis
      </label>
      <p className="text-xs text-gray-600">{draw.points.length} titik{draw.busy ? ' · menghitung jalan…' : ''}</p>
      {draw.notice && <p className="rounded-md bg-danger-light p-2 text-xs text-danger">{draw.notice}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onFinish} disabled={draw.busy} className="btn btn-primary btn-sm">Selesai</button>
        <button type="button" onClick={draw.undo} disabled={!draw.points.length || draw.busy} className="btn btn-light btn-sm"><Undo2 size={14} /> Urungkan</button>
        <button type="button" onClick={draw.clear} disabled={!draw.points.length || draw.busy} className="btn btn-light btn-sm"><Eraser size={14} /> Hapus semua</button>
        <button type="button" onClick={draw.cancel} className="btn btn-light btn-sm">Batal</button>
      </div>
    </div>
  )
}

export default function Corridors() {
  const [list, setList] = useState<Corridor[]>([])
  const [mode, setMode] = useState<Mode>({ t: 'list' })
  const [fit, setFit] = useState<Fit | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const draw = useDrawing()

  const load = useCallback(() => api.corridors().then(setList).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const currentId = mode.t === 'corridor' ? mode.form.id : mode.t === 'alt' ? mode.corridorId : undefined
  const selected = list.find((c) => c.id === currentId) ?? null
  const setForm = (form: Form) => setMode((m) => (m.t === 'corridor' ? { ...m, form } : m.t === 'alt' ? { ...m, form } : m))

  const zoomTo = (g: Line) => g.length && setFit({ key: `fit-${Date.now()}`, points: g })
  const openCorridor = (c: Corridor) => { draw.cancel(); setError(''); setMode({ t: 'corridor', form: toForm(c) }); zoomTo(c.geometry) }
  const backToList = () => { draw.cancel(); setError(''); setMode({ t: 'list' }) }
  const finishDraw = () => { const g = draw.finish(); if (g && mode.t !== 'list') { setForm({ ...mode.form, geometry: g }); zoomTo(g) } }

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await fn() } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const saveCorridor = () => run(async () => {
    if (mode.t !== 'corridor') return
    const f = mode.form
    if (!f.name.trim()) throw new Error('Nama wajib diisi')
    if (f.geometry.length < 2) throw new Error('Gambar ruas jalannya di peta dulu')
    const body = { name: f.name, description: f.description, geometry: f.geometry, active: f.active }
    const c = f.id ? await api.updateCorridor(f.id, body) : await api.createCorridor(body)
    await load()
    setMode({ t: 'corridor', form: toForm(c) })
  })

  const removeCorridor = () => run(async () => {
    if (mode.t !== 'corridor' || !mode.form.id) return
    if (!confirm(`Hapus koridor "${mode.form.name}" beserta jalur alternatifnya? Tidak bisa dibatalkan.`)) return
    await api.removeCorridor(mode.form.id)
    await load()
    backToList()
  })

  const saveAlt = () => run(async () => {
    if (mode.t !== 'alt') return
    const f = mode.form
    if (!f.name.trim()) throw new Error('Nama wajib diisi')
    if (f.geometry.length < 2) throw new Error('Gambar jalur alternatifnya di peta dulu')
    const body = { name: f.name, description: f.description, geometry: f.geometry, active: f.active }
    const c = f.id ? await api.updateAlt(f.id, body) : await api.addAlt(mode.corridorId, body)
    await load()
    openCorridor(c)
  })

  const removeAlt = (id: number, name: string) => run(async () => {
    if (!confirm(`Hapus jalur alternatif "${name}"?`)) return
    await api.removeAlt(id)
    await load()
  })

  // ---------- panel kiri ----------
  let panel: React.ReactNode

  if (mode.t === 'list') {
    panel = (
      <>
        <div className="flex items-center justify-between border-b border-gray-200 p-4">
          <h1 className="flex items-center gap-2 text-base font-semibold text-gray-900">Koridor <span className="badge badge-gray">{list.length}</span></h1>
          <button onClick={() => { draw.cancel(); setMode({ t: 'corridor', form: empty() }) }} className="btn btn-primary btn-sm"><Plus size={14} /> Tambah</button>
        </div>
        {error && <p className="m-4 rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
        <ul className="flex-1 divide-y divide-dashed divide-gray-300 overflow-y-auto">
          {list.map((c) => (
            <li key={c.id}>
              <button onClick={() => openCorridor(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-100">
                <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[c.status] }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-gray-900">{c.name}</span>
                  <span className="block text-xs text-gray-500">{fmtLength(length(c.geometry))} · {c.alts.length} jalur alternatif{c.active ? '' : ' · nonaktif'}</span>
                </span>
                <span className={`badge ${BADGE[c.status]}`}>{LABEL[c.status]}</span>
              </button>
            </li>
          ))}
          {!list.length && !error && (
            <li className="space-y-2 p-6 text-center text-sm text-gray-500">
              <p>Belum ada koridor.</p>
              <p className="text-xs">Koridor adalah ruas jalan yang sering macet. Gambar ruasnya, tambahkan jalur alternatif, lalu petugas bisa menandai statusnya.</p>
            </li>
          )}
        </ul>
      </>
    )
  } else if (mode.t === 'corridor') {
    const f = mode.form
    panel = (
      <>
        <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
          <button onClick={backToList} aria-label="Kembali" className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100"><ArrowLeft size={18} /></button>
          <h2 className="text-base font-semibold text-gray-900">{f.id ? 'Edit Koridor' : 'Koridor Baru'}</h2>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div>
            <label className="label">Nama ruas *</label>
            <input className="input" value={f.name} onChange={(e) => setForm({ ...f, name: e.target.value })} placeholder="Jl. Jenderal Sudirman (Pringsewu)" />
          </div>
          <div>
            <label className="label">Keterangan</label>
            <textarea className="input" rows={2} value={f.description} onChange={(e) => setForm({ ...f, description: e.target.value })} placeholder="Padat saat hari pasar dan jam pulang kerja" />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={f.active} onChange={(e) => setForm({ ...f, active: e.target.checked })} />
            Aktif (tampil di aplikasi user)
          </label>

          <div>
            <label className="label">Garis ruas jalan *</label>
            {draw.active ? (
              <DrawBar draw={draw} what="ruas jalan" onFinish={finishDraw} />
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-dashed border-gray-300 bg-gray-100 p-3">
                <span className="text-sm text-gray-700">
                  {f.geometry.length ? <><b>{f.geometry.length}</b> titik · {fmtLength(length(f.geometry))}</> : 'Belum digambar'}
                </span>
                <button onClick={draw.start} className="btn btn-light-primary btn-sm"><Pencil size={14} /> {f.geometry.length ? 'Gambar ulang' : 'Gambar di peta'}</button>
              </div>
            )}
            <p className="hint">Gambar satu ruas yang dilewati kendaraan dari ujung ke ujung. Pertanyaan jalur alternatif muncul bila rute pengguna menyusuri ruas ini.</p>
          </div>

          {f.id && selected && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="label mb-0">Jalur alternatif</label>
                <button onClick={() => { draw.cancel(); setMode({ t: 'alt', corridorId: f.id!, form: empty() }) }} className="btn btn-light-primary btn-sm"><Plus size={14} /> Tambah</button>
              </div>
              {selected.alts.length === 0 && (
                <p className="rounded-lg bg-warning-light p-3 text-xs text-warning-text">Belum ada jalur alternatif. Tanpa itu, pengguna tidak akan ditanya apa-apa saat ruas ini macet.</p>
              )}
              <ul className="space-y-2">
                {selected.alts.map((a) => {
                  const same = overlapFraction(a.geometry, selected.geometry)
                  return (
                    <li key={a.id} className="rounded-lg border border-gray-200 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-gray-900">{a.name}</div>
                          <div className="text-xs text-gray-500">{fmtLength(length(a.geometry))}{a.active ? '' : ' · nonaktif'}</div>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button onClick={() => { draw.cancel(); setMode({ t: 'alt', corridorId: f.id!, form: toForm(a) }); zoomTo(a.geometry) }} aria-label="Edit" className="btn btn-light-primary btn-sm px-2"><Pencil size={14} /></button>
                          <button onClick={() => removeAlt(a.id, a.name)} aria-label="Hapus" className="btn btn-light-danger btn-sm px-2"><Trash2 size={14} /></button>
                        </div>
                      </div>
                      {same > 0.5 && (
                        <p className="mt-2 flex items-start gap-1.5 text-xs text-warning-text"><TriangleAlert size={14} className="mt-0.5 shrink-0" /> {Math.round(same * 100)}% jalur ini berimpit dengan ruas utama, jadi tidak menghindari kemacetan.</p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {!f.id && <p className="rounded-lg bg-primary-light p-3 text-xs text-gray-700">Simpan koridor dulu, setelah itu jalur alternatif bisa ditambahkan.</p>}

          {error && <p className="rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
        </div>
        <div className="flex gap-2 border-t border-gray-200 p-4">
          <button onClick={saveCorridor} disabled={busy || draw.active} className="btn btn-primary flex-1">{busy ? 'Menyimpan…' : 'Simpan'}</button>
          <button onClick={backToList} className="btn btn-light">Tutup</button>
          {f.id && <button onClick={removeCorridor} disabled={busy} aria-label="Hapus koridor" title="Hapus koridor" className="btn btn-light-danger px-3"><Trash2 size={16} /></button>}
        </div>
      </>
    )
  } else {
    const f = mode.form
    const parent = list.find((c) => c.id === mode.corridorId)
    const same = parent && f.geometry.length >= 2 ? overlapFraction(f.geometry, parent.geometry) : 0
    panel = (
      <>
        <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
          <button onClick={() => parent && openCorridor(parent)} aria-label="Kembali" className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100"><ArrowLeft size={18} /></button>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-gray-900">{f.id ? 'Edit Jalur Alternatif' : 'Jalur Alternatif Baru'}</h2>
            <p className="truncate text-xs text-gray-500">untuk {parent?.name}</p>
          </div>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          <div>
            <label className="label">Nama jalur *</label>
            <input className="input" value={f.name} onChange={(e) => setForm({ ...f, name: e.target.value })} placeholder="Lewat Jl. Pringsewu - Pardasuka" />
          </div>
          <div>
            <label className="label">Keterangan (tampil ke user)</label>
            <textarea className="input" rows={2} value={f.description} onChange={(e) => setForm({ ...f, description: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={f.active} onChange={(e) => setForm({ ...f, active: e.target.checked })} />
            Aktif
          </label>

          <div>
            <label className="label">Garis jalur alternatif *</label>
            {draw.active ? (
              <DrawBar draw={draw} what="jalur alternatif" onFinish={finishDraw} />
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-dashed border-gray-300 bg-gray-100 p-3">
                <span className="text-sm text-gray-700">
                  {f.geometry.length ? <><b>{f.geometry.length}</b> titik · {fmtLength(length(f.geometry))}</> : 'Belum digambar'}
                </span>
                <button onClick={draw.start} className="btn btn-light-primary btn-sm"><Pencil size={14} /> {f.geometry.length ? 'Gambar ulang' : 'Gambar di peta'}</button>
              </div>
            )}
            <p className="hint">Mulai dari ujung ruas utama, lewati jalan lain yang menghindari ruas macet, dan berakhir di ujung ruas yang satunya. Arahnya dibalik otomatis sesuai arah perjalanan pengguna.</p>
          </div>

          {same > 0.5 && (
            <p className="flex items-start gap-2 rounded-lg bg-warning-light p-3 text-xs text-warning-text">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {Math.round(same * 100)}% jalur ini berimpit dengan ruas utama, jadi tidak menghindari kemacetan. Periksa kembali gambarnya.
            </p>
          )}
          {error && <p className="rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
        </div>
        <div className="flex gap-2 border-t border-gray-200 p-4">
          <button onClick={saveAlt} disabled={busy || draw.active} className="btn btn-primary flex-1">{busy ? 'Menyimpan…' : 'Simpan'}</button>
          <button onClick={() => parent && openCorridor(parent)} className="btn btn-light">Batal</button>
        </div>
      </>
    )
  }

  const draft = draw.active ? { line: draw.line, points: draw.points } : null

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <section className="flex h-1/2 w-full flex-col bg-white lg:h-full lg:w-[26rem] lg:shrink-0 lg:border-r lg:border-gray-200">{panel}</section>
      <div className="h-1/2 min-w-0 flex-1 lg:h-full">
        <CorridorMap
          corridors={list}
          highlight={currentId ?? null}
          alts={selected?.alts ?? []}
          draft={draft}
          drawing={draw.active}
          fit={fit}
          onClick={draw.add}
          onPick={openCorridor}
        />
      </div>
    </div>
  )
}
