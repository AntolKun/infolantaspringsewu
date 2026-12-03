import { useState } from 'react'
import { api, type Line } from './api'

/**
 * Alat gambar garis di peta. Tiap klik menambah satu titik; bila "ikuti jalan" aktif, garis di antara dua titik
 * diambil dari rute jalan sebenarnya (Valhalla) sehingga menempel ke jalan tanpa harus mengklik tiap tikungan.
 * Bila rute gagal dihitung (titik jauh dari jalan), jatuh ke garis lurus dan memberi tahu.
 */
export function useDrawing() {
  const [active, setActive] = useState(false)
  const [points, setPoints] = useState<[number, number][]>([]) // titik yang diklik
  const [segments, setSegments] = useState<Line[]>([]) // segments[i] = garis dari points[i] ke points[i+1]
  const [snap, setSnap] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const flatten = (): Line => {
    const out: Line = []
    for (const s of segments) for (const p of s) {
      const last = out[out.length - 1]
      if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p)
    }
    return out
  }

  const start = () => { setActive(true); setPoints([]); setSegments([]); setNotice('') }
  const cancel = () => { setActive(false); setPoints([]); setSegments([]); setNotice('') }
  const clear = () => { setPoints([]); setSegments([]); setNotice('') }
  const undo = () => {
    setNotice('')
    setPoints((p) => p.slice(0, -1))
    setSegments((s) => s.slice(0, -1))
  }

  async function add(lat: number, lng: number) {
    if (!active || busy) return
    const p: [number, number] = [+lat.toFixed(6), +lng.toFixed(6)]
    if (!points.length) { setPoints([p]); return }
    const last = points[points.length - 1]
    setNotice('')
    let seg: Line = [last, p]
    if (snap) {
      setBusy(true)
      try {
        const r = await api.route({ lat: last[0], lng: last[1] }, { lat: p[0], lng: p[1] })
        seg = r.geometry
      } catch (e) {
        setNotice(`${(e as Error).message} Memakai garis lurus untuk bagian ini.`)
      } finally {
        setBusy(false)
      }
    }
    setPoints((pts) => [...pts, p])
    setSegments((s) => [...s, seg])
  }

  /** Menyelesaikan gambar. Mengembalikan garisnya, atau null (dengan pesan) bila belum cukup. */
  function finish(): Line | null {
    const g = flatten()
    if (g.length < 2) { setNotice('Tambahkan minimal dua titik.'); return null }
    setActive(false)
    setPoints([])
    setSegments([])
    return g
  }

  return { active, points, line: flatten(), snap, setSnap, busy, notice, start, cancel, clear, undo, add, finish }
}
