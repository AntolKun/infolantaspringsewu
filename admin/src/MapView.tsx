import { useEffect } from 'react'
import L from 'leaflet'
import { MapContainer, TileLayer, Marker, Circle, useMap, useMapEvents } from 'react-leaflet'
import { useSettings } from './settings'
import type { FlyTarget, LL, MapProps } from './mapTypes'
import VectorBasemap, { LOCAL_BOUNDS } from './VectorBasemap'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const pin = (color: string, icon: string, off = false) =>
  L.divIcon({
    className: '',
    html: `<div class="pin${off ? ' off' : ''}" style="background:${esc(color)}"><span>${esc(icon)}</span></div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 34],
  })

function FlyTo({ target }: { target: FlyTarget | null }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), 15))
  }, [target?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function Clicks({ onClick }: { onClick?: (p: LL) => void }) {
  useMapEvents({ click: (e) => onClick?.(e.latlng) })
  return null
}

export default function MapView({ markers, draft, flyTo, onPick, onMapClick, onDraftMove }: MapProps) {
  const { settings: s } = useSettings()
  const local = s.basemap === 'local'
  return (
    <MapContainer
      center={[s.center_lat, s.center_lng]}
      zoom={s.zoom}
      className="h-full w-full"
      {...(local && { maxBounds: LOCAL_BOUNDS, minZoom: 8 })}
    >
      {local ? <VectorBasemap /> : s.basemap === 'mapbox' && s.mapbox_token ? (
        <TileLayer url={`https://api.mapbox.com/styles/v1/${s.mapbox_style}/tiles/256/{z}/{x}/{y}@2x?access_token=${s.mapbox_token}`} attribution="&copy; Mapbox &copy; OpenStreetMap" maxZoom={19} />
      ) : <TileLayer url={s.tile_url} attribution="&copy; OpenStreetMap" maxZoom={19} />}
      <Clicks onClick={onMapClick} />
      <FlyTo target={flyTo} />
      {markers.map((m) => (
        <Marker
          key={m.id}
          position={[m.lat, m.lng]}
          icon={pin(m.color, m.icon, !m.active)}
          eventHandlers={{ click: () => onPick(m) }}
        />
      ))}
      {draft && (
        <>
          <Marker
            position={[draft.lat, draft.lng]}
            icon={pin(draft.color, draft.icon)}
            draggable
            zIndexOffset={1000}
            eventHandlers={{ dragend: (e) => onDraftMove((e.target as L.Marker).getLatLng()) }}
          />
          <Circle
            center={[draft.lat, draft.lng]}
            radius={draft.radius}
            pathOptions={{ color: draft.color, weight: 2, fillOpacity: 0.12 }}
          />
        </>
      )}
    </MapContainer>
  )
}
