import { useEffect, useState } from 'react'
import { Route, TriangleAlert } from 'lucide-react'
import { ANSWER_SECONDS } from './useDetour'
import { STATUS_LABEL, type Offer } from './corridor'
import { fmtDist } from './route'

// Pertanyaan YA/TIDAK besar (mudah ditekan saat berkendara). Tanpa jawaban 20 detik = tetap di rute.
export default function DetourPrompt({ offer, extra, onYes, onNo }: { offer: Offer; extra: number; onYes: () => void; onNo: () => void }) {
  const [left, setLeft] = useState(ANSWER_SECONDS)
  useEffect(() => {
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(t)
  }, [])

  const c = offer.corridor
  return (
    <div className="anim-up fixed inset-x-0 bottom-0 z-[1450] rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,.25)]" role="alertdialog" aria-label="Gunakan jalur alternatif?">
      <div className="h-1.5 overflow-hidden rounded-t-3xl bg-gray-200">
        <div className="h-full bg-primary transition-[width] duration-1000 ease-linear" style={{ width: `${(left / ANSWER_SECONDS) * 100}%` }} />
      </div>
      <div className="px-5 pt-4 pb-5 safe-b">
        <div className="flex items-start gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-danger-light text-danger"><TriangleAlert size={24} /></span>
          <div className="min-w-0">
            <div className="text-xs font-semibold tracking-wide text-danger uppercase">{fmtDist(offer.toEntry)} di depan · {STATUS_LABEL[c.status]}</div>
            <h2 className="text-lg leading-snug font-bold text-gray-900">{c.name}</h2>
            {c.status_note && <p className="mt-1 text-sm text-gray-700">{c.status_note}</p>}
          </div>
        </div>

        <p className="mt-4 text-base font-semibold text-gray-900">Gunakan jalur alternatif?</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-600">
          <Route size={14} className="shrink-0" /> {offer.alt.name}
          <b className="ml-1 shrink-0 text-gray-900">{extra >= 100 ? `+${fmtDist(extra)}` : 'tanpa tambahan jarak'}</b>
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button onClick={onNo} className="h-16 rounded-2xl bg-gray-100 text-lg font-bold text-gray-800 active:bg-gray-200">Tidak</button>
          <button onClick={onYes} className="h-16 rounded-2xl bg-primary text-lg font-bold text-white active:bg-primary-active">Ya</button>
        </div>
        <p className="mt-3 text-center text-xs text-gray-600">Tanpa jawaban, tetap di rute utama ({left} dtk)</p>
      </div>
    </div>
  )
}
