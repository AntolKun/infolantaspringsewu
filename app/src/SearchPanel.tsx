import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Building2, Clock, MapPin, Route, Search, X } from 'lucide-react'
import { api, type SearchResult } from './api'

export type Dest = { lat: number; lng: number; label: string }
type LL = { lat: number; lng: number }

const RECENT_KEY = 'recent_dest'
const MAX_RECENT = 6

function loadRecent(): Dest[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    return Array.isArray(v) ? v.slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

function saveRecent(d: Dest) {
  try {
    const rest = loadRecent().filter((r) => !(r.label === d.label && Math.abs(r.lat - d.lat) < 1e-4 && Math.abs(r.lng - d.lng) < 1e-4))
    localStorage.setItem(RECENT_KEY, JSON.stringify([d, ...rest].slice(0, MAX_RECENT)))
  } catch {
    /* penyimpanan tidak tersedia (mode privat): riwayat saja yang hilang */
  }
}

function Icon({ r }: { r: SearchResult }) {
  if (r.kind === 'marker') return <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-lg" style={{ background: r.color }}>{r.icon}</span>
  const I = r.kind === 'jalan' ? Route : r.kind === 'wilayah' ? MapPin : Building2
  return <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gray-100 text-gray-700"><I size={18} /></span>
}

// Pencarian tujuan ala peta: saran muncul saat mengetik (marker kita lebih dulu, lalu tempat di Lampung).
export default function SearchPanel({ near, onPick, onClose }: { near: LL | null; onPick: (d: Dest) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [degraded, setDegraded] = useState(false)
  const [error, setError] = useState('')
  const [recent, setRecent] = useState(loadRecent)
  const nearRef = useRef(near)
  nearRef.current = near

  const term = q.trim()

  useEffect(() => {
    setError('')
    if (term.length < 2) { setResults([]); setLoading(false); setDegraded(false); return }
    setLoading(true)
    const ctl = new AbortController()
    const t = setTimeout(() => {
      api.search(term, nearRef.current, ctl.signal)
        .then((r) => { setResults(r.results); setDegraded(r.degraded); setLoading(false) })
        .catch((e) => { if (e.name !== 'AbortError') { setError(e.message); setLoading(false) } })
    }, 250) // tunggu pengguna berhenti mengetik sebentar
    return () => { clearTimeout(t); ctl.abort() }
  }, [term])

  const pick = (d: Dest) => { saveRecent(d); onPick(d) }
  const pickResult = (r: SearchResult) => pick({ lat: r.lat, lng: r.lng, label: r.sub && r.source === 'place' ? `${r.label}, ${r.sub.split(',')[0]}` : r.label })

  return (
    <div className="fixed inset-0 z-[1500] flex flex-col bg-white">
      <form onSubmit={(e) => { e.preventDefault(); if (results[0]) pickResult(results[0]) }} className="safe-t flex items-center gap-2 border-b border-gray-200 px-3 pb-3">
        <button type="button" onClick={onClose} aria-label="Kembali" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-gray-700"><ArrowLeft size={22} /></button>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari tempat di Lampung"
          className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-gray-500" />
        {q && <button type="button" onClick={() => setQ('')} aria-label="Hapus" className="grid h-9 w-9 place-items-center rounded-full bg-gray-100 text-gray-700"><X size={16} /></button>}
      </form>

      <div className="flex-1 overflow-y-auto">
        {!term && recent.length > 0 && (
          <>
            <div className="flex items-center justify-between px-4 pt-4 pb-1">
              <span className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Terakhir dicari</span>
              <button onClick={() => { try { localStorage.removeItem(RECENT_KEY) } catch { /* abaikan */ } setRecent([]) }} className="text-xs font-semibold text-primary">Hapus</button>
            </div>
            {recent.map((d, i) => (
              <button key={i} onClick={() => pick(d)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gray-100 text-gray-700"><Clock size={18} /></span>
                <span className="line-clamp-2 text-[15px] text-gray-900">{d.label}</span>
              </button>
            ))}
          </>
        )}

        {results.map((r, i) => (
          <button key={`${r.source}${i}`} onClick={() => pickResult(r)} className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-3 text-left active:bg-gray-100">
            <Icon r={r} />
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold text-gray-900">{r.label}</span>
              {r.sub && <span className="block truncate text-sm text-gray-600">{r.sub}</span>}
            </span>
          </button>
        ))}

        {loading && !results.length && <p className="p-6 text-center text-sm text-gray-600"><Search size={16} className="mr-1 inline" /> Mencari…</p>}
        {degraded && <p className="m-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Pencarian tempat sedang tidak tersedia. Yang ditampilkan hanya marker.</p>}
        {error && <p className="m-4 rounded-xl bg-danger-light p-3 text-sm text-danger">{error}</p>}
        {term.length >= 2 && !loading && !results.length && !error && (
          <p className="p-6 text-center text-sm text-gray-600">Tidak ada hasil untuk “{term}”. Coba kata kunci lain, atau tekan lama di peta untuk memilih titik.</p>
        )}
        {!term && <p className="px-6 py-5 text-center text-xs text-gray-600">Tip: tekan lama di peta untuk memilih titik mana saja sebagai tujuan.</p>}
      </div>
    </div>
  )
}
