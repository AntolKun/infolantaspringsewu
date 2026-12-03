// Membaca "lat, lng" hasil salin dari Google Maps (titik sebagai desimal). Mengembalikan null jika tidak valid.
export function parseCoords(text: string): { lat: number; lng: number } | null {
  const m = text.replace(/[()°]/g, '').match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/)
  if (!m) return null
  const lat = Number(m[1])
  const lng = Number(m[2])
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 ? { lat, lng } : null
}
