export type Category = { id: number; name: string; color: string; icon: string }
export type CategoryInput = Omit<Category, 'id'>
export type Img = { id: number; url: string }
export type Marker = {
  id: number
  category_id: number
  title: string
  description: string
  lat: number
  lng: number
  trigger_radius: number
  voice_text: string
  active: boolean
  announce: boolean
  color: string
  icon: string
  category_name: string
  images: Img[]
  updated_at: string
}
export type MarkerInput = Omit<Marker, 'id' | 'color' | 'icon' | 'category_name' | 'images' | 'updated_at'>
export type Settings = {
  map_provider: 'leaflet' | 'google'
  basemap: 'local' | 'raster' | 'mapbox'
  mapbox_token: string
  mapbox_style: string
  google_maps_key: string
  tile_url: string
  center_lat: number
  center_lng: number
  zoom: number
  traffic_layer: 'on' | 'off'
  traffic_auto: 'on' | 'off'
  search_provider: 'photon' | 'tomtom'
  traffic_ready?: boolean // hanya dari server: key TomTom terpasang
}
export type User = { id: number; username: string; name: string }

export type BackupItem = { name: string; kind: 'manual' | 'otomatis' | 'sebelum-pulih'; size: number; at: string }
export type RestoreResult = { counts: Record<string, number>; photos: number; createdAt: string }

export type Health = 'ok' | 'warn' | 'down'
export type MonitorComponent = {
  id: string
  label: string
  every: number
  status: Health
  detail: string
  ms: number | null
  at: string | null
  uptime24: number | null
  uptime7: number | null
  strip: (Health | 'none')[] // 96 kotak, masing-masing 15 menit, dari 24 jam lalu sampai sekarang
}
export type MonitorData = { now: string; overall: Health; components: MonitorComponent[] }

export type SearchMiss = { q: string; hits: number; first_at: string; last_at: string }

export type Status = 'lancar' | 'padat' | 'macet' | 'tutup'
export type Line = [number, number][] // [[lat, lng], ...]
// Asal status yang tampil: manual (petugas), otomatis (data lalu lintas), belum (otomatis menyala tapi belum ada data segar), bawaan (otomatis mati).
export type Source = 'manual' | 'otomatis' | 'belum' | 'bawaan'
export type Alt = {
  id: number; name: string; description: string; geometry: Line; active: boolean
  status: Status; status_note: string; status_until: string | null; status_updated_at: string; status_updated_by: string; source: Source
}
export type TrafficAuto = { enabled: boolean; lastRun?: string | null; lastCalls?: number; today?: number; dailyCap?: number; nextInMs?: number; lastError?: string
  tiles?: { today: number; dailyCap: number; pausedUntil: string | null } | null
  search?: { today: number; dailyCap: number } }
export type Corridor = {
  id: number
  name: string
  description: string
  geometry: Line
  active: boolean
  status: Status
  status_note: string
  status_until: string | null
  status_updated_at: string
  status_updated_by: string
  source: Source
  alts: Alt[]
}
export type CorridorInput = { name: string; description: string; geometry: Line; active: boolean }

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !url.endsWith('/login') && !url.endsWith('/me')) window.dispatchEvent(new Event('unauthorized'))
  if (!res.ok) throw new ApiError(data.error ?? 'Permintaan gagal', res.status)
  return data
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  me: () => req<User>('/api/me'),
  login: (username: string, password: string) => req<User>('/api/login', json('POST', { username, password })),
  logout: () => req('/api/logout', { method: 'POST' }),
  changePassword: (current: string, next: string) => req('/api/me/password', json('PUT', { current, next })),

  settings: () => req<Settings>('/api/settings'),
  saveSettings: (s: Settings) => req<Settings>('/api/settings', json('PUT', s)),

  categories: () => req<Category[]>('/api/categories'),
  createCategory: (c: CategoryInput) => req<Category>('/api/categories', json('POST', c)),
  updateCategory: (id: number, c: CategoryInput) => req<Category>(`/api/categories/${id}`, json('PUT', c)),
  removeCategory: (id: number) => req(`/api/categories/${id}`, { method: 'DELETE' }),

  markers: () => req<Marker[]>('/api/markers'),
  create: (m: MarkerInput) => req<Marker>('/api/markers', json('POST', m)),
  update: (id: number, m: MarkerInput) => req<Marker>(`/api/markers/${id}`, json('PUT', m)),
  remove: (id: number) => req(`/api/markers/${id}`, { method: 'DELETE' }),
  addImages: (id: number, files: File[]) => {
    const fd = new FormData()
    files.forEach((f) => fd.append('files', f))
    return req<Marker>(`/api/markers/${id}/images`, { method: 'POST', body: fd })
  },
  removeImage: (id: number) => req(`/api/images/${id}`, { method: 'DELETE' }),

  monitor: () => req<MonitorData>('/api/monitor'),
  searchMisses: () => req<SearchMiss[]>('/api/search-misses'),
  clearSearchMisses: (q?: string) => req(`/api/search-misses${q ? `?q=${encodeURIComponent(q)}` : ''}`, { method: 'DELETE' }),
  backups: () => req<BackupItem[]>('/api/backups'),
  createBackup: () => req<BackupItem>('/api/backups', { method: 'POST' }),
  removeBackup: (name: string) => req(`/api/backups/${name}`, { method: 'DELETE' }),
  restoreBackup: (name: string, confirm: string) => req<RestoreResult>('/api/backups/restore', json('POST', { name, confirm })),
  restoreUpload: (file: File, confirm: string) => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('confirm', confirm)
    return req<RestoreResult>('/api/backups/restore-upload', { method: 'POST', body: fd })
  },

  corridors: () => req<Corridor[]>('/api/corridors'),
  createCorridor: (b: CorridorInput) => req<Corridor>('/api/corridors', json('POST', b)),
  updateCorridor: (id: number, b: CorridorInput) => req<Corridor>(`/api/corridors/${id}`, json('PUT', b)),
  removeCorridor: (id: number) => req(`/api/corridors/${id}`, { method: 'DELETE' }),
  setStatus: (id: number, b: { status: Status; note: string; hours: number | null }) =>
    req<Corridor>(`/api/corridors/${id}/status`, json('PUT', b)),
  setAltStatus: (id: number, b: { status: Status; note: string; hours: number | null }) =>
    req<Corridor>(`/api/alts/${id}/status`, json('PUT', b)),
  trafficAuto: () => req<TrafficAuto>('/api/traffic-auto'),
  addAlt: (corridorId: number, b: CorridorInput) => req<Corridor>(`/api/corridors/${corridorId}/alts`, json('POST', b)),
  updateAlt: (id: number, b: CorridorInput) => req<Corridor>(`/api/alts/${id}`, json('PUT', b)),
  removeAlt: (id: number) => req<Corridor>(`/api/alts/${id}`, { method: 'DELETE' }),
  // dipakai alat gambar: garis menempel ke jalan di antara dua titik
  route: (from: { lat: number; lng: number }, to: { lat: number; lng: number }) =>
    req<{ distance: number; geometry: [number, number][] }>('/api/route', json('POST', { from, to })),
}
