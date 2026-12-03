import { useEffect, useRef, useState } from 'react'
import { useSettings } from './settings'
import type { MapProps } from './mapTypes'

let loader: Promise<void> | null = null
function loadGoogle(key: string) {
  if (typeof google !== 'undefined' && google.maps) return Promise.resolve()
  return (loader ??= new Promise<void>((resolve, reject) => {
    ;(window as unknown as Record<string, unknown>).__gmInit = () => resolve()
    const s = document.createElement('script')
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&callback=__gmInit&loading=async`
    s.onerror = () => { loader = null; reject(new Error('Gagal memuat Google Maps. Periksa koneksi internet.')) }
    document.head.append(s)
  }))
}

const svgPin = (color: string, icon: string): google.maps.Icon => {
  const c = /^#[0-9a-f]{6}$/i.test(color) ? color : '#555555'
  const i = icon.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="42" viewBox="0 0 34 42">` +
    `<path d="M17 41C17 41 2 26 2 15a15 15 0 0130 0c0 11-15 26-15 26z" fill="${c}" stroke="#fff" stroke-width="2"/>` +
    `<text x="17" y="20" font-size="14" text-anchor="middle">${i}</text></svg>`
  return {
    url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
    scaledSize: new google.maps.Size(34, 42),
    anchor: new google.maps.Point(17, 41),
  }
}

export default function GoogleMapView(props: MapProps) {
  const { settings: s } = useSettings()
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<google.maps.Map | null>(null)
  const p = useRef(props)
  p.current = props
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let dead = false
    ;(window as unknown as Record<string, unknown>).gm_authFailure = () =>
      setError('API key Google Maps ditolak. Periksa key, penagihan, dan pembatasan referrer di Google Cloud.')
    loadGoogle(s.google_maps_key)
      .then(() => {
        if (dead || !el.current) return
        const m = new google.maps.Map(el.current, {
          center: { lat: s.center_lat, lng: s.center_lng },
          zoom: s.zoom,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
          clickableIcons: false,
        })
        m.addListener('click', (e: google.maps.MapMouseEvent) => {
          if (e.latLng) p.current.onMapClick?.({ lat: e.latLng.lat(), lng: e.latLng.lng() })
        })
        map.current = m
        setReady(true)
      })
      .catch((e) => setError(e.message))
    return () => { dead = true }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready) return
    const list = props.markers.map((m) => {
      const mk = new google.maps.Marker({
        map: map.current!,
        position: { lat: m.lat, lng: m.lng },
        icon: svgPin(m.color, m.icon),
        opacity: m.active ? 1 : 0.45,
        title: m.title,
      })
      mk.addListener('click', () => p.current.onPick(m))
      return mk
    })
    return () => list.forEach((mk) => mk.setMap(null))
  }, [ready, props.markers])

  const d = props.draft
  useEffect(() => {
    if (!ready || !d) return
    const mk = new google.maps.Marker({
      map: map.current!,
      position: { lat: d.lat, lng: d.lng },
      icon: svgPin(d.color, d.icon),
      draggable: true,
      zIndex: 1000,
    })
    mk.addListener('dragend', () => {
      const ll = mk.getPosition()
      if (ll) p.current.onDraftMove({ lat: ll.lat(), lng: ll.lng() })
    })
    const circle = new google.maps.Circle({
      map: map.current!,
      center: { lat: d.lat, lng: d.lng },
      radius: d.radius,
      strokeColor: d.color,
      strokeWeight: 2,
      fillColor: d.color,
      fillOpacity: 0.12,
      clickable: false,
    })
    return () => { mk.setMap(null); circle.setMap(null) }
  }, [ready, d?.lat, d?.lng, d?.radius, d?.color, d?.icon]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const f = props.flyTo
    if (!ready || !f || !map.current) return
    map.current.panTo({ lat: f.lat, lng: f.lng })
    if ((map.current.getZoom() ?? 0) < 15) map.current.setZoom(15)
  }, [ready, props.flyTo?.key]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative h-full w-full">
      <div ref={el} className="h-full w-full" />
      {error && (
        <div className="absolute inset-x-4 top-4 z-10 rounded-md border border-danger/30 bg-danger-light p-3 text-sm text-danger shadow">
          {error} Buka <b>Pengaturan</b> untuk memperbaiki key atau kembali ke Leaflet.
        </div>
      )}
    </div>
  )
}
