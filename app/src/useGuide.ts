import { useEffect, useMemo, useRef, useState } from 'react'
import { announce, guideAt, prepare, snap, type Prepared, type RouteData, type Step } from './route'
import type { Fix } from './useNavigation'

export type Progress = { step: Step; index: number; toNext: number; remaining: number; off: number }

const OFF_ROUTE_M = 40 // lebih dari ini dari garis rute = dianggap keluar jalur
const OFF_ROUTE_FIXES = 3 // harus berturut-turut, supaya satu pembacaan GPS yang meleset tidak memicu hitung ulang
const REROUTE_GAP_MS = 10_000
const ARRIVE_M = 25

type Opts = {
  route: RouteData | null
  active: boolean // panduan hanya berjalan setelah pengguna menekan Mulai
  pos: Fix | null
  voice: boolean
  say: (text: string) => void
  onReroute: () => void
  onArrive: () => void
}

/** Panduan belok: posisi pada rute, belokan berikutnya, suara, deteksi keluar jalur, dan tiba di tujuan. */
export function useGuide({ route, active, pos, voice, say, onReroute, onArrive }: Opts) {
  const prepared = useMemo<Prepared | null>(() => (route ? prepare(route) : null), [route])
  const [progress, setProgress] = useState<Progress | null>(null)

  const said = useRef(new Set<string>())
  const along = useRef(0)
  const offCount = useRef(0)
  const lastReroute = useRef(0)
  const arrived = useRef(false)
  const cb = useRef({ voice, say, onReroute, onArrive })
  cb.current = { voice, say, onReroute, onArrive }

  // rute baru (termasuk hasil hitung ulang) atau panduan dimulai: mulai dari awal
  useEffect(() => {
    said.current.clear()
    along.current = 0
    offCount.current = 0
    arrived.current = false
    setProgress(null)
  }, [prepared, active])

  useEffect(() => {
    if (!active || !prepared || !pos) return
    const s = snap(prepared, pos, along.current)
    along.current = s.along
    const g = guideAt(prepared, s.along)
    setProgress({ step: g.step, index: g.index, toNext: g.toNext, remaining: g.remaining, off: s.off })

    if (g.remaining < ARRIVE_M) {
      if (!arrived.current) { arrived.current = true; cb.current.onArrive() }
      return
    }

    if (s.off > OFF_ROUTE_M) {
      offCount.current++
      if (offCount.current >= OFF_ROUTE_FIXES && Date.now() - lastReroute.current > REROUTE_GAP_MS) {
        lastReroute.current = Date.now()
        offCount.current = 0
        cb.current.onReroute()
      }
      return
    }
    offCount.current = 0

    const text = announce(g.toNext, g.step, g.index, pos.speed ?? 0, said.current)
    if (text && cb.current.voice) cb.current.say(text)
  }, [pos?.lat, pos?.lng, active]) // eslint-disable-line react-hooks/exhaustive-deps

  return { prepared, progress }
}
