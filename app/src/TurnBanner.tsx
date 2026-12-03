import { ArrowLeft, ArrowRight, ArrowUp, ArrowUpLeft, ArrowUpRight, Flag, RotateCw, Undo2, type LucideIcon } from 'lucide-react'
import { fmtDist, type Step } from './route'

// Kode manuver Valhalla → ikon. 4–6 tujuan, 9–11 kanan, 12–13 putar balik, 14–16 kiri, 26–27 bundaran.
function iconFor(type: number): LucideIcon {
  if (type >= 4 && type <= 6) return Flag
  if (type === 9 || type === 18 || type === 20 || type === 23 || type === 36) return ArrowUpRight
  if (type === 10 || type === 11) return ArrowRight
  if (type === 12 || type === 13) return Undo2
  if (type === 14 || type === 15) return ArrowLeft
  if (type === 16 || type === 19 || type === 21 || type === 24 || type === 37) return ArrowUpLeft
  if (type === 26 || type === 27) return RotateCw
  return ArrowUp
}

export default function TurnBanner({ step, toNext, offRoute }: { step: Step; toNext: number; offRoute: boolean }) {
  const Icon = iconFor(step.type)
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-[1100] safe-t px-3">
      <div className="pointer-events-auto flex items-center gap-4 rounded-2xl bg-ink p-4 text-white shadow-xl">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-primary"><Icon size={30} strokeWidth={2.6} /></span>
        <div className="min-w-0">
          {offRoute ? (
            <div className="text-base font-semibold">Di luar jalur, menghitung ulang…</div>
          ) : (
            <>
              <div className="text-2xl leading-none font-bold">{fmtDist(toNext)}</div>
              <div className="mt-1 text-[15px] leading-snug text-gray-200">{step.text}</div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
