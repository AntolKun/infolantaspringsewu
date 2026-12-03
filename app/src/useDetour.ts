import { useEffect, useMemo, useRef, useState } from 'react'
import { offerFor, overlaps, type Corridor, type Offer, type Overlap } from './corridor'
import type { Prepared } from './route'

export const ANSWER_SECONDS = 20

type Opts = {
  prepared: Prepared | null
  corridors: Corridor[]
  remaining: number | null // sisa jarak rute (m); null bila panduan belum berjalan
  speed: number
  guiding: boolean
}

/**
 * Menentukan kapan jalur alternatif ditawarkan: rute yang sedang dipandu akan melewati koridor macet/tutup.
 * Pertanyaan diajukan sekali per koridor selama satu panduan; tanpa jawaban dalam 20 detik dianggap "tidak".
 * (Menghitung rute alternatif dan mengucapkan pertanyaan dilakukan pemanggil, agar jarak tambahannya ikut disebut.)
 */
export function useDetour({ prepared, corridors, remaining, speed, guiding }: Opts) {
  // dihitung ulang hanya saat rute atau data koridor berubah, bukan tiap pembaruan posisi
  const found = useMemo<Overlap[]>(() => (prepared ? overlaps(prepared, corridors) : []), [prepared, corridors])
  const answered = useRef(new Set<number>())
  const [offer, setOffer] = useState<Offer | null>(null)

  useEffect(() => {
    if (!guiding) { answered.current.clear(); setOffer(null) }
  }, [guiding])

  useEffect(() => {
    if (!guiding || !prepared || remaining == null || offer) return
    const total = prepared.cum[prepared.cum.length - 1]
    const o = offerFor(found, total - remaining, speed, answered.current)
    if (!o) return
    answered.current.add(o.corridor.id)
    setOffer(o)
  }, [remaining]) // eslint-disable-line react-hooks/exhaustive-deps

  // tanpa jawaban = tetap di rute
  useEffect(() => {
    if (!offer) return
    const t = setTimeout(() => setOffer(null), ANSWER_SECONDS * 1000)
    return () => clearTimeout(t)
  }, [offer])

  return { found, offer, dismiss: () => setOffer(null) }
}
