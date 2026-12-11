import { Navigation, Volume2, X } from 'lucide-react'
import type { Marker } from './api'
import { say } from './speech'

export default function MarkerSheet({ marker: m, onNavigate, onClose }: { marker: Marker; onNavigate: () => void; onClose: () => void }) {
  return (
    <div className="anim-up fixed inset-x-0 bottom-0 z-[1300] max-h-[75dvh] overflow-y-auto rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,.18)]">
      <div className="sticky top-0 z-10 flex items-center justify-between bg-white px-5 pt-3 pb-2">
        <span className="mx-auto h-1 w-10 rounded-full bg-gray-300" />
        <button onClick={onClose} aria-label="Tutup" className="absolute top-2.5 right-3 grid h-9 w-9 place-items-center rounded-full bg-gray-100 text-gray-700">
          <X size={18} />
        </button>
      </div>

      <div className="px-5 pb-6 safe-b">
        <div className="flex items-start gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl" style={{ background: m.color }}>{m.icon}</span>
          <div className="min-w-0 pr-8">
            <span className="text-xs font-semibold tracking-wide uppercase" style={{ color: m.color }}>{m.category_name}</span>
            <h2 className="text-lg leading-snug font-semibold text-gray-900">{m.title}</h2>
          </div>
        </div>

        {m.images.length > 0 && (
          <div className="no-scrollbar -mx-5 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5">
            {m.images.map((img) => (
              <img key={img.id} src={img.url} alt={m.title} className="h-44 w-[85%] shrink-0 snap-center rounded-2xl object-cover first:ml-0 sm:w-72" />
            ))}
          </div>
        )}

        {m.description && <p className="mt-4 text-[15px] leading-relaxed whitespace-pre-line text-gray-700">{m.description}</p>}

        {m.announce !== false && (
          <p className="mt-4 rounded-xl bg-gray-100 px-4 py-3 text-sm text-gray-600">
            Peringatan suara diberikan sekitar <b>{m.trigger_radius} meter</b> sebelum titik ini.
          </p>
        )}

        <button onClick={onNavigate} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary text-sm font-semibold text-white active:bg-primary-active">
          <Navigation size={18} /> Navigasi ke sini
        </button>

        {m.voice_text && (
          <button onClick={() => say(m.voice_text)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-primary-light py-3 text-sm font-semibold text-primary">
            <Volume2 size={18} /> Dengarkan peringatan
          </button>
        )}
      </div>
    </div>
  )
}
