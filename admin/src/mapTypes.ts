import type { Marker } from './api'

export type LL = { lat: number; lng: number }
export type DraftPin = LL & { radius: number; color: string; icon: string }
export type FlyTarget = LL & { key: string }

export type MapProps = {
  markers: Marker[]
  draft: DraftPin | null
  flyTo: FlyTarget | null
  onPick: (m: Marker) => void
  onMapClick?: (p: LL) => void
  onDraftMove: (p: LL) => void
}
