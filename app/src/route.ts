import { bearing, distance, type LL } from './geofence.ts'

export type Step = {
  type: number // kode manuver Valhalla
  text: string
  say: string
  street: string
  distance: number // panjang langkah ini (m)
  start: number // indeks di geometry tempat langkah dimulai
}
export type RouteData = {
  distance: number
  duration: number
  geometry: [number, number][] // [lat, lng]
  steps: Step[]
}
export type Prepared = RouteData & { cum: number[] } // cum[i] = jarak (m) dari awal rute sampai titik i

const pt = (p: [number, number]): LL => ({ lat: p[0], lng: p[1] })

export function prepare(r: RouteData): Prepared {
  const cum = [0]
  for (let i = 1; i < r.geometry.length; i++) cum.push(cum[i - 1] + distance(pt(r.geometry[i - 1]), pt(r.geometry[i])))
  return { ...r, cum }
}

/**
 * Menempelkan posisi ke garis rute. `off` = jarak tegak lurus ke rute (m), `along` = jarak di sepanjang rute (m).
 * `hint` (along sebelumnya) membatasi pencarian ke sekitar posisi terakhir supaya rute yang melintasi dirinya sendiri
 * tidak membuat posisi melompat; bila terlalu jauh dari rute, baru dicari di seluruh rute.
 */
export function snap(r: Prepared, p: LL, hint = 0): { off: number; along: number } {
  const kLat = 111320
  const kLng = 111320 * Math.cos((p.lat * Math.PI) / 180)
  const scan = (from: number, to: number) => {
    let best = { off: Infinity, along: 0 }
    for (let i = 0; i < r.geometry.length - 1; i++) {
      if (r.cum[i + 1] < from || r.cum[i] > to) continue
      const ax = (r.geometry[i][1] - p.lng) * kLng, ay = (r.geometry[i][0] - p.lat) * kLat
      const dx = (r.geometry[i + 1][1] - p.lng) * kLng - ax, dy = (r.geometry[i + 1][0] - p.lat) * kLat - ay
      const len2 = dx * dx + dy * dy
      const t = len2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0
      const off = Math.hypot(ax + t * dx, ay + t * dy)
      if (off < best.off) best = { off, along: r.cum[i] + t * (r.cum[i + 1] - r.cum[i]) }
    }
    return best
  }
  const near = scan(hint - 150, hint + 2500)
  return near.off <= 60 ? near : scan(-Infinity, Infinity)
}

/** Belokan berikutnya di depan posisi `along`. Langkah terakhir (tujuan) dipakai bila tak ada belokan lagi. */
export function guideAt(r: Prepared, along: number) {
  const total = r.cum[r.cum.length - 1]
  for (let k = 1; k < r.steps.length; k++) {
    const at = r.cum[r.steps[k].start]
    if (at > along + 2) return { index: k, step: r.steps[k], toNext: at - along, remaining: total - along }
  }
  const last = r.steps.length - 1
  return { index: last, step: r.steps[last], toNext: total - along, remaining: total - along }
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/**
 * Kalimat yang harus diucapkan sekarang (atau null). Tiap langkah paling banyak dua kali:
 * pemberitahuan jauh ("Dalam 300 meter, …") dan pemberitahuan dekat (instruksi saja).
 * Makin cepat kendaraan, makin awal pemberitahuan diberikan.
 */
export function announce(toNext: number, step: Step, index: number, speed: number, said: Set<string>): string | null {
  const near = Math.max(80, speed * 6)
  const far = Math.max(350, speed * 18)
  const nearKey = `${index}:near`
  const farKey = `${index}:far`
  if (step.type >= 4 && step.type <= 6) {
    // tujuan: satu pemberitahuan jauh saja; kalimat "telah tiba" diucapkan sekali oleh panduan saat sampai
    if (toNext <= far && !said.has(farKey)) {
      said.add(farKey)
      const sisi = step.type === 5 ? ' di sebelah kanan' : step.type === 6 ? ' di sebelah kiri' : ''
      return `Tujuan Anda dalam ${Math.max(50, Math.round(toNext / 50) * 50)} meter${sisi}`
    }
    return null
  }
  if (toNext <= near && !said.has(nearKey)) {
    said.add(nearKey)
    said.add(farKey)
    return step.say
  }
  if (toNext <= far && toNext > near * 1.5 && !said.has(farKey)) {
    said.add(farKey)
    return `Dalam ${Math.round(toNext / 50) * 50} meter, ${lowerFirst(step.say)}`
  }
  return null
}

/** Titik di jarak `d` meter dari awal rute (untuk simulasi mengemudi), beserta arah geraknya. */
export function pointAt(r: Prepared, d: number): LL & { heading: number } {
  const total = r.cum[r.cum.length - 1]
  const x = Math.min(Math.max(d, 0), total)
  let i = 0
  while (i < r.cum.length - 2 && r.cum[i + 1] < x) i++
  const a = pt(r.geometry[i]), b = pt(r.geometry[i + 1])
  const seg = r.cum[i + 1] - r.cum[i]
  const t = seg ? (x - r.cum[i]) / seg : 0
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t, heading: bearing(a, b) }
}

export const fmtDist = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`)

export function fmtTime(sec: number) {
  const min = Math.max(1, Math.round(sec / 60))
  return min < 60 ? `${min} mnt` : `${Math.floor(min / 60)} j ${min % 60} mnt`
}
