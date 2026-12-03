export type LL = { lat: number; lng: number }
export type Pos = LL & { heading?: number | null; speed?: number | null } // speed: m/s, heading: derajat dari utara
export type Target = LL & { id: number; trigger_radius: number }

const R = 6371000
const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

export const LEAD_SECONDS = 8 // peringatan diberikan paling lambat sekian detik sebelum titik
export const MIN_MOVING = 1.5 // m/s: di bawah ini arah (heading) dianggap tidak bisa dipercaya
export const MAX_ANGLE = 70 // derajat: titik harus berada di depan, bukan di samping/belakang

export function distance(a: LL, b: LL): number {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function bearing(a: LL, b: LL): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat))
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng))
  return (deg(Math.atan2(y, x)) + 360) % 360
}

export function destination(a: LL, bearingDeg: number, meters: number): LL {
  const d = meters / R
  const b = rad(bearingDeg)
  const lat1 = rad(a.lat)
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b))
  const lng2 = rad(a.lng) + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2))
  return { lat: deg(lat2), lng: deg(lng2) }
}

const angleDiff = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

// Makin cepat, makin awal peringatan diberikan (jarak minimal tetap radius dari admin).
export const effectiveRadius = (t: Target, speed?: number | null) => Math.max(t.trigger_radius, (speed ?? 0) * LEAD_SECONDS)

/**
 * Titik yang harus diumumkan sekarang. `announced` menyimpan titik yang sudah diumumkan dan
 * dimutakhirkan di sini: satu titik hanya diumumkan sekali, dan baru bisa diumumkan lagi
 * setelah pengguna keluar dari zonanya (1,5× radius).
 */
export function due<T extends Target>(pos: Pos, targets: T[], announced: Set<number>): T[] {
  const moving = (pos.speed ?? 0) >= MIN_MOVING && pos.heading != null
  const out: { t: T; d: number }[] = []
  for (const t of targets) {
    const r = effectiveRadius(t, pos.speed)
    const d = distance(pos, t)
    if (d > r * 1.5) { announced.delete(t.id); continue }
    if (d > r || announced.has(t.id)) continue
    if (moving && angleDiff(bearing(pos, t), pos.heading!) > MAX_ANGLE) continue // sudah lewat / menjauh
    announced.add(t.id)
    out.push({ t, d })
  }
  return out.sort((a, b) => a.d - b.d).map((x) => x.t)
}
