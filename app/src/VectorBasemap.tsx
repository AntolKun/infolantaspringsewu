import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import { leafletLayer } from 'protomaps-leaflet'

// Wilayah yang tercakup file tiles/lampung.pmtiles (lihat --bbox saat ekstraksi).
export const LOCAL_BOUNDS: [[number, number], [number, number]] = [[-6.4, 103.4], [-3.4, 106.2]]

// Peta vektor dari file PMTiles lokal (data OpenStreetMap lewat Protomaps).
export default function VectorBasemap() {
  const map = useMap()
  useEffect(() => {
    const layer = leafletLayer({
      url: '/tiles/lampung.pmtiles',
      flavor: 'light',
      lang: 'id',
      maxDataZoom: 15, // zoom lebih dekat dari ini memperbesar tile zoom 15
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    })
    layer.addTo(map)
    return () => { layer.remove() }
  }, [map])
  return null
}
