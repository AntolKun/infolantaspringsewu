import { useCallback, useEffect, useState } from 'react'
import { CircleCheck, Clock, Construction, Octagon, TrafficCone } from 'lucide-react'
import { api, type Alt, type Corridor, type Source, type Status, type TrafficAuto } from '../api'
import { STATUS_COLOR } from '../CorridorMap'
import { Page } from '../Layout'

const OPTIONS: { status: Status; label: string; icon: typeof CircleCheck; tone: string }[] = [
  { status: 'lancar', label: 'Lancar', icon: CircleCheck, tone: 'bg-success-light text-success-text' },
  { status: 'padat', label: 'Padat', icon: TrafficCone, tone: 'bg-warning-light text-warning-text' },
  { status: 'macet', label: 'Macet', icon: Construction, tone: 'bg-danger-light text-danger' },
  { status: 'tutup', label: 'Tutup', icon: Octagon, tone: 'bg-gray-200 text-gray-800' },
]
const LABEL: Record<Status, string> = { lancar: 'Lancar', padat: 'Padat', macet: 'Macet', tutup: 'Ditutup' }
const HOURS = [{ v: '1', t: '1 jam' }, { v: '3', t: '3 jam' }, { v: '6', t: '6 jam' }, { v: '12', t: '12 jam' }, { v: '', t: 'Sampai diubah' }]

const time = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const BADGE: Record<Status, string> = { lancar: 'badge-success', padat: 'badge-warning', macet: 'badge-danger', tutup: 'badge-gray' }
const GRAY = '#9aa0a6'
// Status "lancar" tanpa data segar (otomatis menyala) bukan berarti lancar; tampilkan sebagai belum dipantau.
const unknown = (x: { source: Source }) => x.source === 'belum'
const barColor = (x: { status: Status; source: Source }) => (unknown(x) ? GRAY : STATUS_COLOR[x.status])

function StatusBadge({ x }: { x: { status: Status; source: Source } }) {
  if (unknown(x)) return <span className="badge badge-gray shrink-0">Belum dipantau</span>
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {x.source === 'otomatis' && <span className="text-[10px] font-medium tracking-wide text-gray-500 uppercase">otomatis</span>}
      {x.source === 'manual' && <span className="text-[10px] font-medium tracking-wide text-gray-500 uppercase">manual</span>}
      <span className={`badge ${BADGE[x.status]}`}>{LABEL[x.status]}</span>
    </span>
  )
}

// Jalur alternatif: lihat statusnya dan (bila petugas tahu) tandai manual supaya tidak ditawarkan ke pengguna.
function AltRow({ a, onSaved }: { a: Alt; onSaved: (c: Corridor) => void }) {
  const [busy, setBusy] = useState(false)
  async function pick(s: Status) {
    setBusy(true)
    try { onSaved(await api.setAltStatus(a.id, { status: s, note: '', hours: s === 'lancar' ? null : 6 })) } finally { setBusy(false) }
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-gray-100 px-3 py-2">
      <div className="min-w-0">
        <span className="block truncate text-sm font-medium text-gray-900">{a.name}</span>
        {a.source !== 'bawaan' && a.status_note && a.status !== 'lancar' && <span className="block text-xs text-gray-600">{a.status_note}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <StatusBadge x={a} />
        <select disabled={busy} value="" onChange={(e) => e.target.value && pick(e.target.value as Status)} className="input h-8 w-28 py-0 text-xs" aria-label="Tandai manual 6 jam">
          <option value="">Tandai…</option>
          <option value="padat">Padat (6 jam)</option>
          <option value="macet">Macet (6 jam)</option>
          <option value="tutup">Tutup (6 jam)</option>
          <option value="lancar">Lepas manual</option>
        </select>
      </div>
    </div>
  )
}

function Card({ c, onSaved }: { c: Corridor; onSaved: (c: Corridor) => void }) {
  const [pending, setPending] = useState<Status | null>(null)
  const [note, setNote] = useState('')
  const [hours, setHours] = useState('6')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(status: Status) {
    setBusy(true)
    setError('')
    try {
      onSaved(await api.setStatus(c.id, { status, note: status === 'lancar' ? '' : note, hours: status === 'lancar' || hours === '' ? null : Number(hours) }))
      setPending(null)
      setNote('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const choose = (s: Status) => {
    if (s === c.status && !pending) return
    if (s === 'lancar') { save('lancar'); return }
    setPending(s)
    setNote(s === c.status ? c.status_note : '')
  }

  return (
    <section className="card overflow-hidden">
      <div className="h-1.5" style={{ background: barColor(c) }} />
      <div className="card-body space-y-4">
        <div>
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold text-gray-900">{c.name}</h2>
            <StatusBadge x={c} />
          </div>
          {c.status !== 'lancar' && (
            <div className="mt-2 space-y-1 text-sm text-gray-700">
              {c.status_note && <p>{c.status_note}</p>}
              {c.source === 'manual' && (
                <p className="flex items-center gap-1.5 text-xs text-gray-500">
                  <Clock size={12} /> Diubah {time(c.status_updated_at)}{c.status_updated_by ? ` oleh ${c.status_updated_by}` : ''}
                  {c.status_until ? ` · berlaku sampai ${time(c.status_until)}` : ' · sampai diubah'}
                </p>
              )}
            </div>
          )}
          {unknown(c) && <p className="mt-2 text-xs text-gray-500">Belum ada data lalu lintas yang segar untuk ruas ini. Tandai manual bila perlu.</p>}
          {!c.alts.length && c.status !== 'lancar' && <p className="mt-2 text-xs text-warning-text">Koridor ini belum punya jalur alternatif.</p>}
        </div>

        {c.alts.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold tracking-wide text-gray-500 uppercase">Jalur alternatif</div>
            {c.alts.map((a) => <AltRow key={a.id} a={a} onSaved={onSaved} />)}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {OPTIONS.map((o) => {
            const on = (pending ?? c.status) === o.status
            return (
              <button key={o.status} onClick={() => choose(o.status)} disabled={busy}
                className={`flex h-16 flex-col items-center justify-center gap-1 rounded-lg text-sm font-semibold transition ${on ? `${o.tone} ring-2 ring-current` : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
                <o.icon size={20} /> {o.label}
              </button>
            )
          })}
        </div>

        {pending && (
          <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-100 p-4">
            <p className="text-sm font-semibold text-gray-900">Tandai {LABEL[pending].toLowerCase()}</p>
            <div>
              <label className="label">Catatan (tampil ke pengguna)</label>
              <input className="input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Mis. kecelakaan di KM 12, antrean ±2 km" />
            </div>
            <div>
              <label className="label">Berlaku</label>
              <select className="input" value={hours} onChange={(e) => setHours(e.target.value)}>
                {HOURS.map((h) => <option key={h.v} value={h.v}>{h.t}</option>)}
              </select>
              <p className="hint">Setelah waktunya habis, status otomatis kembali lancar supaya tidak tersangkut.</p>
            </div>
            {error && <p className="rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
            <div className="flex gap-2">
              <button onClick={() => save(pending)} disabled={busy} className="btn btn-primary flex-1">{busy ? 'Menyimpan…' : 'Simpan status'}</button>
              <button onClick={() => { setPending(null); setError('') }} className="btn btn-light">Batal</button>
            </div>
          </div>
        )}
        {!pending && error && <p className="rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
      </div>
    </section>
  )
}

export default function StatusJalan() {
  const [list, setList] = useState<Corridor[]>([])
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [auto, setAuto] = useState<TrafficAuto | null>(null)

  const load = useCallback(
    () => {
      api.trafficAuto().then(setAuto).catch(() => {})
      return api.corridors().then((l) => { setList(l); setLoaded(true) }).catch((e) => setError(e.message))
    },
    [],
  )
  useEffect(() => {
    load()
    const t = setInterval(load, 60_000) // petugas lain bisa mengubah status juga
    return () => clearInterval(t)
  }, [load])

  const active = list.filter((c) => c.active)
  const problem = active.filter((c) => c.status !== 'lancar').length

  return (
    <Page title="Status Jalan" subtitle={loaded ? `${problem} dari ${active.length} ruas sedang tidak lancar` : 'Memuat…'}>
      {error && <p className="mb-4 rounded-md bg-danger-light p-3 text-sm text-danger">Gagal memuat: {error}</p>}
      {auto && (
        <p className={`mb-4 rounded-md p-3 text-xs ${auto.enabled ? 'bg-success-light text-success-text' : 'bg-gray-100 text-gray-600'}`}>
          {auto.enabled
            ? `Status otomatis (TomTom) aktif · pembaruan terakhir ${auto.lastRun ? time(auto.lastRun) : 'belum ada'} · ${auto.today ?? 0}/${auto.dailyCap ?? '?'} panggilan hari ini`
            : 'Status otomatis mati: semua status diisi petugas. Nyalakan di Pengaturan.'}
          {auto.lastError ? ` · galat terakhir: ${auto.lastError}` : ''}
        </p>
      )}
      {loaded && !active.length && (
        <p className="card p-6 text-center text-sm text-gray-500">Belum ada koridor aktif. Tambahkan dulu di menu Koridor.</p>
      )}
      <div className="space-y-4">
        {active.map((c) => (
          <Card key={c.id} c={c} onSaved={(n) => setList((l) => l.map((x) => (x.id === n.id ? n : x)))} />
        ))}
      </div>
    </Page>
  )
}
