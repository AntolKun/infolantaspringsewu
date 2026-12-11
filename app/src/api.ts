import type { RouteData } from './route'
import type { Corridor } from './corridor'

export type Marker = {
  id: number
  category_id: number
  title: string
  description: string
  lat: number
  lng: number
  trigger_radius: number
  voice_text: string
  announce: boolean
  color: string
  icon: string
  category_name: string
  images: { id: number; url: string }[]
}

export type Settings = {
  map_provider: 'leaflet' | 'google'
  basemap: 'local' | 'raster' | 'mapbox'
  tile_url: string
  mapbox_token?: string
  mapbox_style?: string
  center_lat: number
  center_lng: number
  zoom: number
  traffic_layer?: 'on' | 'off'
  traffic_ready?: boolean
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'Gagal memuat data')
  return data
}

type LL = { lat: number; lng: number }

export type SearchResult = {
  source: 'marker' | 'place'
  label: string
  sub: string
  lat: number
  lng: number
  kind: 'marker' | 'jalan' | 'wilayah' | 'tempat'
  icon?: string // hanya untuk marker
  color?: string
}

export const api = {
  search: (q: string, near: LL | null, signal?: AbortSignal) => {
    const params = new URLSearchParams({ q })
    if (near) { params.set('lat', String(near.lat)); params.set('lng', String(near.lng)) }
    return req<{ results: SearchResult[]; degraded: boolean }>(`/api/search?${params}`, { signal })
  },
  markers: () => req<Marker[]>('/api/markers'),
  settings: () => req<Settings>('/api/settings'),
  corridors: () => req<Corridor[]>('/api/corridors'),
  // along (opsional): garis yang harus dilalui rute, mis. jalur alternatif
  route: (from: LL, to: LL, along?: [number, number][]) =>
    req<RouteData>('/api/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, along }),
    }),
}
