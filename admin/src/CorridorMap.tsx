import { Fragment, useEffect } from 'react'
import L from 'leaflet'
import { CircleMarker, MapContainer, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import type { Alt, Corridor, Line, Status } from './api'
import { useSettings } from './settings'
import VectorBasemap, { LOCAL_BOUNDS } from './VectorBasemap'

export const STATUS_COLOR: Record<Status, string> = { lancar: '#34c759', padat: '#ffb020', macet: '#f1416c', tutup: '#1e1e2d' }
export type Fit = { key: string; points: Line }

function Controller({ drawing, fit, onClick }: { drawing: boolean; fit: Fit | null; onClick: (lat: number, lng: number) => void }) {
  const map = useMap()
  useMapEvents({ click: (e) => { if (drawing) onClick(e.latlng.lat, e.latlng.lng) } })
  useEffect(() => {
    if (fit && fit.points.length) map.fitBounds(L.latLngBounds(fit.points), { padding: [40, 40] })
  }, [fit?.key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    map.getContainer().style.cursor = drawing ? 'crosshair' : ''
  }, [drawing, map])
  return null
}

type Props = {
  corridors: Corridor[]
  highlight: number | null // koridor yang sedang dipilih
  alts: Alt[] // jalur alternatif yang ditampilkan (milik koridor terpilih)
  draft: { line: Line; points: [number, number][] } | null // gambar yang sedang dibuat
  drawing: boolean
  fit: Fit | null
  onClick: (lat: number, lng: number) => void
  onPick: (c: Corridor) => void
}

export default function CorridorMap({ corridors, highlight, alts, draft, drawing, fit, onClick, onPick }: Props) {
  const { settings: s } = useSettings()
  const local = s.basemap === 'local'
  return (
    <MapContainer center={[s.center_lat, s.center_lng]} zoom={s.zoom} className="h-full w-full" {...(local && { maxBounds: LOCAL_BOUNDS, minZoom: 8 })}>
      {local ? <VectorBasemap /> : s.basemap === 'mapbox' && s.mapbox_token ? (
        <TileLayer url={`https://api.mapbox.com/styles/v1/${s.mapbox_style}/tiles/256/{z}/{x}/{y}@2x?access_token=${s.mapbox_token}`} attribution="&copy; Mapbox &copy; OpenStreetMap" maxZoom={19} />
      ) : <TileLayer url={s.tile_url} attribution="&copy; OpenStreetMap" maxZoom={19} />}
      <Controller drawing={drawing} fit={fit} onClick={onClick} />

      {corridors.map((c) => {
        const on = c.id === highlight
        return (
          <Fragment key={c.id}>
            <Polyline positions={c.geometry} interactive={false}
              pathOptions={{ color: STATUS_COLOR[c.status], weight: on ? 9 : 6, opacity: c.active ? (on ? 1 : 0.75) : 0.3, lineCap: 'round', lineJoin: 'round', dashArray: c.status === 'tutup' ? '2 10' : undefined }} />
            {!drawing && <Polyline positions={c.geometry} pathOptions={{ color: '#000', weight: 22, opacity: 0.001 }} eventHandlers={{ click: () => onPick(c) }} />}
          </Fragment>
        )
      })}

      {alts.map((a) => (
        <Polyline key={a.id} positions={a.geometry} interactive={false}
          pathOptions={{ color: '#009ef7', weight: 5, dashArray: '10 8', lineCap: 'round', opacity: a.active ? 1 : 0.4 }} />
      ))}

      {draft && (
        <>
          <Polyline positions={draft.line} interactive={false} pathOptions={{ color: '#7239ea', weight: 6, lineCap: 'round', lineJoin: 'round' }} />
          {draft.points.map((p, i) => (
            <CircleMarker key={i} center={p} radius={i === 0 ? 8 : 6} interactive={false}
              pathOptions={{ color: '#fff', weight: 2, fillColor: i === 0 ? '#50cd89' : '#7239ea', fillOpacity: 1 }} />
          ))}
        </>
      )}
    </MapContainer>
  )
}
