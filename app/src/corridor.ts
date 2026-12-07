import { distance, type LL } from './geofence.ts'
import { snap, type Prepared } from './route.ts'

export type Status = 'lancar' | 'padat' | 'macet' | 'tutup'
// Asal status: manual (petugas), otomatis (data lalu lintas), belum (belum ada data segar), bawaan (otomatis mati).
export type Source = 'manual' | 'otomatis' | 'belum' | 'bawaan'
export type Alt = {
  id: number
  name: string
  description: string
  geometry: [number, number][]
  status: Status
  status_note: string
  source: Source
}
export type Corridor = {
  source: Source
  id: number
  name: string
  description: string
  geometry: [number, number][]
  status: Status
  status_note: string
  status_until: string | null
  status_updated_at: string
  status_updated_by: string
  alts: Alt[]
}

// Hanya status ini yang memicu tawaran jalur alternatif; "padat" cukup ditampilkan.
export const BLOCKING: Status[] = ['macet', 'tutup']

const pt = (p: [number, number]): LL => ({ lat: p[0], lng: p[1] })

/** Titik tiap ±step meter sepanjang garis (termasuk kedua ujungnya). */
export function sample(g: [number, number][], step = 50): LL[] {
  const out: LL[] = [pt(g[0])]
  let carry = 0
  for (let i = 1; i < g.length; i++) {
    let a = pt(g[i - 1])
    const b = pt(g[i])
    let seg = distance(a, b)
    while (carry + seg >= step) {
      const t = (step - carry) / seg
      a = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }
      out.push(a)
      seg = distance(a, b)
      carry = 0
    }
    carry += seg
  }
  const last = pt(g[g.length - 1])
  if (distance(out[out.length - 1], last) > 1) out.push(last)
  return out
}

export type Overlap = { corridor: Corridor; enter: number; exit: number; forward: boolean }

/**
 * Apakah rute menyusuri koridor ini? Koridor dianggap dilalui bila sebagian besar (≥60%) titiknya berada
 * dalam 35 m dari rute, sehingga rute yang hanya memotong di persimpangan tidak ikut terhitung.
 * `enter`/`exit` = jarak di sepanjang rute (m) saat masuk/keluar koridor, `forward` = searah garis koridor.
 */
export function overlapWith(r: Prepared, c: Corridor): Overlap | null {
  const pts = sample(c.geometry, 50)
  const on: number[] = []
  for (const p of pts) {
    const s = snap(r, p)
    if (s.off <= 35) on.push(s.along)
  }
  if (on.length < 3 || on.length / pts.length < 0.6) return null
  return { corridor: c, enter: Math.min(...on), exit: Math.max(...on), forward: on[0] <= on[on.length - 1] }
}

export const overlaps = (r: Prepared, cs: Corridor[]): Overlap[] =>
  cs.map((c) => overlapWith(r, c)).filter((o): o is Overlap => o !== null).sort((a, b) => a.enter - b.enter)

/**
 * Jalur alternatif searah perjalanan. Admin boleh menggambarnya searah atau berlawanan dengan koridor,
 * jadi arahnya ditentukan dari kedekatan ujung-ujungnya, lalu dibalik bila pengguna melaju berlawanan.
 */
export function altForTravel(c: Corridor, alt: Alt, forward: boolean): [number, number][] {
  const cs = pt(c.geometry[0]), ce = pt(c.geometry[c.geometry.length - 1])
  const as = pt(alt.geometry[0]), ae = pt(alt.geometry[alt.geometry.length - 1])
  const aligned = distance(as, cs) + distance(ae, ce) <= distance(as, ce) + distance(ae, cs)
  return aligned === forward ? alt.geometry : [...alt.geometry].reverse()
}

export type Offer = { corridor: Corridor; alt: Alt; forward: boolean; toEntry: number }

/**
 * Tawaran jalur alternatif yang harus muncul sekarang (atau null): koridor di depan berstatus macet/tutup,
 * punya jalur alternatif, belum pernah ditanyakan, dan jarak ke pintu masuknya sudah dekat
 * (minimal 500 m, atau 30 detik perjalanan bila lebih cepat).
 */
export function offerFor(list: Overlap[], along: number, speed: number, answered: Set<number>): Offer | null {
  const lead = Math.max(500, speed * 30)
  for (const o of list) {
    // Alternatif tetap ditawarkan walau ikut padat/macet: tujuannya mengalihkan arus supaya jalur utama tidak makin macet.
    // Hanya yang ditutup yang dilewati, karena tidak bisa dilalui.
    const alt = o.corridor.alts.find((a) => a.status !== 'tutup')
    if (!alt || !BLOCKING.includes(o.corridor.status) || answered.has(o.corridor.id)) continue
    const toEntry = o.enter - along
    if (toEntry > 0 && toEntry <= lead) return { corridor: o.corridor, alt, forward: o.forward, toEntry }
  }
  return null
}

export const STATUS_LABEL: Record<Status, string> = { lancar: 'lancar', padat: 'padat', macet: 'macet', tutup: 'ditutup' }

/** "Lancar" tanpa data segar bukan berarti lancar: tampilkan sebagai belum dipantau. */
export const isUnknown = (x: { source: Source }) => x.source === 'belum'
