import { Flag, LocateFixed, Navigation, Play, TriangleAlert, X } from 'lucide-react'
import { fmtDist, fmtTime, type RouteData } from './route'
import type { Dest } from './SearchPanel'

type Props = {
  dest: Dest
  route: RouteData | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string
  demo: boolean // tampilkan tombol demo (hanya saat pengembangan)
  demoRoute: boolean // rute yang sedang ditampilkan berasal dari titik demo
  warnings: string[] // ruas macet/tutup yang dilewati rute ini
  onRouteFromMe: () => void
  onRouteFromDemo: () => void
  onStart: () => void
  onClose: () => void
}

export default function DestinationSheet({ dest, route, status, error, demo, demoRoute, warnings, onRouteFromMe, onRouteFromDemo, onStart, onClose }: Props) {
  return (
    <div className="anim-up fixed inset-x-0 bottom-0 z-[1300] rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,.18)]">
      <div className="px-5 pt-4 pb-5 safe-b">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-ink text-white"><Flag size={20} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Tujuan</div>
            <h2 className="line-clamp-2 text-base leading-snug font-semibold text-gray-900">{dest.label}</h2>
          </div>
          <button onClick={onClose} aria-label="Batalkan tujuan" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-700"><X size={18} /></button>
        </div>

        {status === 'loading' && <p className="mt-4 rounded-xl bg-gray-100 p-3 text-center text-sm text-gray-700">Menghitung rute…</p>}
        {status === 'error' && <p className="mt-4 rounded-xl bg-danger-light p-3 text-sm text-danger">{error}</p>}

        {status === 'ready' && route && (
          <div className="mt-4 flex items-center justify-between rounded-xl bg-primary-light px-4 py-3">
            <div>
              <div className="text-2xl leading-none font-bold text-gray-900">{fmtTime(route.duration)}</div>
              <div className="mt-1 text-sm text-gray-700">{fmtDist(route.distance)}</div>
            </div>
            <button onClick={onStart} className="flex h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-white active:bg-primary-active">
              {demoRoute ? <><Play size={18} /> Mulai demo</> : <><Navigation size={18} /> Mulai</>}
            </button>
          </div>
        )}

        {status === 'ready' && warnings.map((w) => (
          <p key={w} className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" /> {w}
          </p>
        ))}

        {status !== 'loading' && (
          <div className="mt-3 flex flex-col gap-2">
            {status !== 'ready' && (
              <button onClick={onRouteFromMe} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-white active:bg-primary-active">
                <LocateFixed size={18} /> Rute dari lokasi saya
              </button>
            )}
            {demo && (
              <button onClick={onRouteFromDemo} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-gray-100 text-sm font-semibold text-gray-800">
                <Play size={16} /> {status === 'ready' ? 'Hitung ulang' : 'Demo'} dari pusat peta
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
