import { X } from 'lucide-react'
import type { Marker } from './api'

// Peringatan besar di atas layar saat mendekati titik (pelengkap suara, berguna di tempat bising).
export default function AlertBanner({ marker: m, lowered, onOpen, onClose }: { marker: Marker; lowered: boolean; onOpen: () => void; onClose: () => void }) {
  return (
    // lowered: saat panduan belok aktif, banner belokan ada di atas sehingga peringatan ini digeser ke bawahnya
    <div className={`anim-down fixed inset-x-3 z-[1400] mt-[env(safe-area-inset-top)] ${lowered ? 'top-[7.5rem]' : 'top-3'}`} role="alert">
      <div className="flex items-center gap-3 rounded-2xl p-4 text-white shadow-xl" style={{ background: m.color }}>
        <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-white/25 text-3xl">{m.icon}</span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold tracking-wide uppercase opacity-90">{m.category_name} di depan</span>
            <span className="block text-lg leading-tight font-bold">{m.title}</span>
          </span>
        </button>
        <button onClick={onClose} aria-label="Tutup peringatan" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-black/20"><X size={20} /></button>
      </div>
    </div>
  )
}
