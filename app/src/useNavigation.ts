import { useCallback, useEffect, useRef, useState } from 'react'
import { bearing, destination, distance, due, dueSide, type Pos, type Side } from './geofence'
import { pointAt, type Prepared } from './route'
import type { Marker } from './api'
import { startKeepAlive, stopKeepAlive } from './keepAlive'

export type Fix = Pos & { accuracy?: number }

const SIM_SPEED = 15 // m/s ≈ 54 km/jam
const DRIVE_SPEED = 20 // m/s ≈ 72 km/jam
const MAX_ACCURACY = 80 // meter: fix GPS yang lebih kasar tidak dipakai untuk memicu peringatan
const NO_SIDE = /^rawan/i // kategori yang titiknya di badan jalan

/**
 * Posisi pengguna + peringatan marker (geofence). Dipisah dari panduan rute: pelacakan GPS (`tracking`)
 * berjalan sendiri sehingga peringatan aktif tanpa harus memulai navigasi.
 * Sumber posisi: GPS asli, atau simulasi (`sim`: tap peta / demo / mengemudi di rute) untuk mencoba tanpa berkendara.
 */
export function useNavigation(markers: Marker[], onAlert: (m: Marker, meters: number) => void, onSide?: (m: Marker, side: Side) => void) {
  const [tracking, setTracking] = useState(false)
  const [sim, setSim] = useState(false)
  const [pos, setPos] = useState<Fix | null>(null)
  const [error, setError] = useState('')

  const announced = useRef(new Set<number>())
  const markersRef = useRef(markers)
  markersRef.current = markers
  const alertRef = useRef(onAlert)
  alertRef.current = onAlert
  const sideRef = useRef(onSide)
  sideRef.current = onSide
  const sided = useRef(new Set<number>())
  const posRef = useRef<Fix | null>(null)
  const timer = useRef<number>(0)

  const active = tracking || sim

  const feed = useCallback((p: Fix) => {
    posRef.current = p
    setPos(p)
    if (p.accuracy != null && p.accuracy > MAX_ACCURACY) return
    // Marker announce=false (mis. bengkel) hanya tampil di peta, tanpa peringatan.
    const targets = markersRef.current.filter((m) => m.announce !== false)
    due(p, targets, announced.current).forEach((m) => alertRef.current(m, distance(p, m)))
    // Rawan laka/macet/bencana ada di badan jalan: tidak punya sisi kiri/kanan.
    dueSide(p, targets.filter((m) => !NO_SIDE.test(m.category_name)), announced.current, sided.current)
      .forEach(({ t, side }) => sideRef.current?.(t, side))
  }, [])

  // GPS asli (ditunda selama simulasi berjalan)
  useEffect(() => {
    if (!tracking || sim) return
    if (!navigator.geolocation) { setError('Perangkat ini tidak mendukung GPS.'); return }
    setError('')
    const id = navigator.geolocation.watchPosition(
      (g) => { setError(''); feed({ lat: g.coords.latitude, lng: g.coords.longitude, heading: g.coords.heading, speed: g.coords.speed, accuracy: g.coords.accuracy }) },
      (e) => setError(e.code === e.PERMISSION_DENIED ? 'Izin lokasi ditolak. Aktifkan izin lokasi di pengaturan browser.' : 'Sinyal GPS belum didapat.'),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [tracking, sim, feed])

  // Layar tetap menyala selama aktif (suara tidak dijamin bila layar mati)
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    const take = () => navigator.wakeLock.request('screen').then((l) => { lock = l }).catch(() => {})
    const onVisible = () => { if (document.visibilityState === 'visible') take() }
    take()
    document.addEventListener('visibilitychange', onVisible)
    return () => { document.removeEventListener('visibilitychange', onVisible); lock?.release().catch(() => {}) }
  }, [active])

  // Audio senyap + Media Session agar GPS dan suara tidak dibekukan saat layar mati
  useEffect(() => { if (!active) stopKeepAlive() }, [active])

  const stopTimer = () => { clearInterval(timer.current); timer.current = 0 }

  const startTracking = () => {
    startKeepAlive(() => setTracking(false))
    announced.current.clear()
    setError('')
    setTracking(true)
  }

  const stopTracking = () => {
    setTracking(false)
    if (!sim) { setPos(null); posRef.current = null }
  }

  // Mengakhiri simulasi. Bila pelacakan GPS masih aktif, GPS asli melanjutkan sendiri.
  const endSim = () => {
    stopTimer()
    setSim(false)
    setPos(null)
    posRef.current = null
    announced.current.clear()
  }

  // Simulasi: tap peta memindahkan pengguna; arah dihitung dari perpindahan terakhir.
  const simMove = (lat: number, lng: number) => {
    stopTimer()
    const prev = posRef.current
    const moved = prev && distance(prev, { lat, lng }) > 3
    feed({ lat, lng, heading: moved ? bearing(prev!, { lat, lng }) : null, speed: moved ? SIM_SPEED : 0 })
  }

  // Demo: mobil virtual melaju menuju marker, lalu melewatinya.
  const demo = (from: Marker | undefined) => {
    if (!from) return
    stopTimer()
    announced.current.clear()
    setSim(true)
    const heading = 20
    let p = destination(from, heading + 180, 450)
    let steps = 0
    feed({ ...p, heading, speed: SIM_SPEED })
    timer.current = window.setInterval(() => {
      p = destination(p, heading, SIM_SPEED)
      feed({ ...p, heading, speed: SIM_SPEED })
      if (++steps > 45) stopTimer() // ± 450 m menuju + ± 225 m melewati titik
    }, 1000)
  }

  // Simulasi mengemudi menyusuri rute (untuk mencoba panduan belok tanpa GPS), sekitar 72 km/jam.
  const drive = (r: Prepared) => {
    stopTimer()
    announced.current.clear()
    setSim(true)
    const total = r.cum[r.cum.length - 1]
    let d = 0
    const tick = () => {
      const p = pointAt(r, d)
      feed({ lat: p.lat, lng: p.lng, heading: p.heading, speed: DRIVE_SPEED })
      if (d >= total) stopTimer()
      d += DRIVE_SPEED
    }
    tick()
    timer.current = window.setInterval(tick, 1000)
  }

  useEffect(() => stopTimer, [])

  return { tracking, sim, active, pos, error, startTracking, stopTracking, endSim, simMove, demo, drive }
}
