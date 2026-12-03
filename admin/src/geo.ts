import type { Line } from './api'

const R = 6371000
const rad = (d: number) => (d * Math.PI) / 180
type P = [number, number]

export function distance(a: P, b: P): number {
  const dLat = rad(b[0] - a[0])
  const dLng = rad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Panjang garis dalam meter. */
export const length = (g: Line): number => g.reduce((sum, p, i) => (i ? sum + distance(g[i - 1], p) : 0), 0)

/** Titik tiap ±step meter sepanjang garis (termasuk ujung-ujungnya). */
export function sample(g: Line, step = 50): P[] {
  const out: P[] = [g[0]]
  let carry = 0
  for (let i = 1; i < g.length; i++) {
    let a = g[i - 1]
    const b = g[i]
    let seg = distance(a, b)
    while (carry + seg >= step) {
      const t = (step - carry) / seg
      a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      out.push(a)
      seg = distance(a, b)
      carry = 0
    }
    carry += seg
  }
  if (distance(out[out.length - 1], g[g.length - 1]) > 1) out.push(g[g.length - 1])
  return out
}

/** Jarak (m) dari titik p ke garis g. */
export function distanceToLine(p: P, g: Line): number {
  const kLat = 111320
  const kLng = 111320 * Math.cos(rad(p[0]))
  let best = Infinity
  for (let i = 0; i < g.length - 1; i++) {
    const ax = (g[i][1] - p[1]) * kLng, ay = (g[i][0] - p[0]) * kLat
    const dx = (g[i + 1][1] - p[1]) * kLng - ax, dy = (g[i + 1][0] - p[0]) * kLat - ay
    const len2 = dx * dx + dy * dy
    const t = len2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2)) : 0
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return best
}

/** Bagian garis `a` (0–1) yang berada dalam `tol` meter dari garis `b`. Dipakai untuk memeriksa jalur alternatif yang berimpit dengan ruas macet. */
export function overlapFraction(a: Line, b: Line, tol = 35): number {
  const pts = sample(a, 50)
  return pts.filter((p) => distanceToLine(p, b) <= tol).length / pts.length
}

export const fmtLength = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`)
