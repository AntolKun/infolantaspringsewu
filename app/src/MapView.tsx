import { Fragment, useEffect } from 'react'
import L from 'leaflet'
import { MapContainer, TileLayer, Marker as LMarker, Circle, Polyline, useMap, useMapEvents } from 'react-leaflet'
import type { Marker, Settings } from './api'
import type { Fix } from './useNavigation'
import { isUnknown, type Corridor } from './corridor'
import { STATUS_COLOR } from './CorridorSheet'
import VectorBasemap, { LOCAL_BOUNDS } from './VectorBasemap'

export type Fly = { lat: number; lng: number; key: string }
export type Fit = { key: string; points: [number, number][] }
type LL = { lat: number; lng: number }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const pin = (color: string, icon: string) =>
  L.divIcon({
    className: '',
    html: `<div class="pin" style="background:${esc(color)}"><span>${esc(icon)}</span></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 38],
  })

const meIcon = L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] })
const destIcon = pin('#1e1e2d', '🏁')

function Controller({ pos, follow, onUserDrag, fly, fit, onClick, onLongPress }: {
  pos: Fix | null
  follow: boolean
  onUserDrag: () => void
  fly: Fly | null
  fit: Fit | null
  onClick?: (lat: number, lng: number) => void
  onLongPress?: (lat: number, lng: number) => void
}) {
  const map = useMap()
  useMapEvents({
    dragstart: onUserDrag,
    click: (e) => onClick?.(e.latlng.lat, e.latlng.lng),
    contextmenu: (e) => onLongPress?.(e.latlng.lat, e.latlng.lng), // tekan lama di HP, klik kanan di komputer
  })
  useEffect(() => {
    if (follow && pos) map.setView([pos.lat, pos.lng], Math.max(map.getZoom(), 16), { animate: true })
  }, [pos?.lat, pos?.lng, follow]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (fly) map.flyTo([fly.lat, fly.lng], Math.max(map.getZoom(), 15))
  }, [fly?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (fit) map.fitBounds(L.latLngBounds(fit.points), { paddingTopLeft: [24, 150], paddingBottomRight: [24, 280] })
  }, [fit?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

// Atribusi sumber peta (wajib oleh lisensi OpenStreetMap/TomTom/Mapbox) diringkas menjadi ikon kecil "i";
// ketuk untuk membukanya, ketuk lagi (atau tunggu 6 detik) untuk menutup. Tulisan "Leaflet" dihilangkan (prefix kosong).
function Attribution() {
  const map = useMap()
  useEffect(() => {
    const ctrl = L.control.attribution({ prefix: false, position: 'bottomright' }).addTo(map)
    const el = ctrl.getContainer()!
    el.classList.add('attr-collapsed')
    let t: ReturnType<typeof setTimeout>
    const toggle = (e: Event) => {
      e.stopPropagation()
      const open = el.classList.toggle('attr-collapsed') === false
      clearTimeout(t)
      if (open) t = setTimeout(() => el.classList.add('attr-collapsed'), 6000)
    }
    el.addEventListener('click', toggle)
    L.DomEvent.disableClickPropagation(el)
    return () => { clearTimeout(t); el.removeEventListener('click', toggle); ctrl.remove() }
  }, [map])
  return null
}

type Props = {
  settings: Settings
  markers: Marker[]
  selected: Marker | null
  pos: Fix | null
  follow: boolean
  fly: Fly | null
  fit: Fit | null
  route: [number, number][] | null
  dest: LL | null
  corridors: Corridor[]
  selectedCorridor: Corridor | null
  onCorridor: (c: Corridor) => void
  onSelect: (m: Marker) => void
  onUserDrag: () => void
  onMapClick?: (lat: number, lng: number) => void
  onLongPress?: (lat: number, lng: number) => void
  traffic?: boolean // lapisan lalu lintas (TomTom); dinyalakan pengguna lewat tombol dan hanya bila admin mengizinkan
  onTrafficError?: () => void
}

let trafficErrors = 0

export default function MapView({ settings: s, traffic, onTrafficError, markers, selected, pos, follow, fly, fit, route, dest, corridors, selectedCorridor, onCorridor, onSelect, onUserDrag, onMapClick, onLongPress }: Props) {
  const local = s.basemap === 'local'
  const mapbox = s.basemap === 'mapbox' && !!s.mapbox_token
  return (
    <MapContainer
      center={[s.center_lat, s.center_lng]}
      zoom={s.zoom}
      zoomControl={false}
      attributionControl={false}
      className="h-full w-full"
      {...(local && { maxBounds: LOCAL_BOUNDS, minZoom: 8 })}
    >
      {local ? <VectorBasemap /> : mapbox ? (
        <TileLayer url={`https://api.mapbox.com/styles/v1/${s.mapbox_style || 'mapbox/streets-v12'}/tiles/256/{z}/{x}/{y}@2x?access_token=${s.mapbox_token}`}
          attribution="&copy; Mapbox &copy; OpenStreetMap" maxZoom={19} />
      ) : <TileLayer url={s.tile_url} attribution="&copy; OpenStreetMap" maxZoom={19} />}
      {traffic && (
        <TileLayer url="/api/traffic/{z}/{x}/{y}.png" opacity={0.85} zIndex={10} maxZoom={19} maxNativeZoom={16}
          attribution="Lalu lintas &copy; TomTom"
          eventHandlers={{
            // beberapa tile gagal berturut-turut (server menjeda layer / batas harian) → beri tahu, jangan diam-diam kosong
            tileerror: () => { if (++trafficErrors >= 4) { trafficErrors = 0; onTrafficError?.() } },
            tileload: () => { trafficErrors = 0 },
          }} />
      )}
      <Attribution />
      <Controller pos={pos} follow={follow} onUserDrag={onUserDrag} fly={fly} fit={fit} onClick={onMapClick} onLongPress={onLongPress} />

      {corridors.map((c) => (
        <Fragment key={c.id}>
          <Polyline positions={c.geometry} interactive={false}
            pathOptions={{ color: isUnknown(c) ? '#9aa0a6' : STATUS_COLOR[c.status], weight: c.status === 'lancar' ? 4 : 7, opacity: c.status === 'lancar' ? 0.6 : 0.9, lineCap: 'round', lineJoin: 'round', dashArray: c.status === 'tutup' ? '2 10' : isUnknown(c) ? '6 8' : undefined }} />
          {/* garis transparan yang lebih tebal agar mudah diketuk jari */}
          <Polyline positions={c.geometry} pathOptions={{ color: '#000', weight: 22, opacity: 0.001 }} eventHandlers={{ click: () => onCorridor(c) }} />
        </Fragment>
      ))}
      {selectedCorridor?.alts.map((a) => (
        <Polyline key={`alt-${a.id}`} positions={a.geometry} interactive={false} pathOptions={{ color: '#009ef7', weight: 5, dashArray: '10 8', lineCap: 'round' }} />
      ))}

      {route && (
        <>
          <Polyline positions={route} pathOptions={{ color: '#fff', weight: 11, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }} interactive={false} />
          <Polyline positions={route} pathOptions={{ color: '#009ef7', weight: 6, lineCap: 'round', lineJoin: 'round' }} interactive={false} />
        </>
      )}

      {markers.map((m) => (
        <LMarker key={m.id} position={[m.lat, m.lng]} icon={pin(m.color, m.icon)} eventHandlers={{ click: () => onSelect(m) }} />
      ))}
      {selected && (
        <Circle center={[selected.lat, selected.lng]} radius={selected.trigger_radius}
          pathOptions={{ color: selected.color, weight: 2, fillOpacity: 0.14 }} />
      )}
      {dest && <LMarker position={[dest.lat, dest.lng]} icon={destIcon} zIndexOffset={1500} interactive={false} />}
      {pos && (
        <>
          {pos.accuracy != null && pos.accuracy < 500 && (
            <Circle center={[pos.lat, pos.lng]} radius={pos.accuracy} pathOptions={{ color: '#009ef7', weight: 1, fillOpacity: 0.08 }} />
          )}
          <LMarker position={[pos.lat, pos.lng]} icon={meIcon} zIndexOffset={2000} interactive={false} />
        </>
      )}
    </MapContainer>
  )
}
