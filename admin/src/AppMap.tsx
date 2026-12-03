import { useSettings } from './settings'
import MapView from './MapView'
import GoogleMapView from './GoogleMapView'
import type { MapProps } from './mapTypes'

// Peta yang dipakai mengikuti pengaturan admin (Leaflet atau Google Maps).
export default function AppMap(props: MapProps) {
  const { settings } = useSettings()
  return settings.map_provider === 'google' && settings.google_maps_key
    ? <GoogleMapView {...props} />
    : <MapView {...props} />
}
