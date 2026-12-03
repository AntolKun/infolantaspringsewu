/**
 * Alamat IP klien, dipakai untuk pembatas kecepatan permintaan.
 * Di belakang proxy/tunnel (Cloudflare, Caddy) alamat soket adalah milik proxy, jadi semua pengguna akan terlihat sebagai satu IP
 * dan saling terkena batas. Header proxy hanya dipercaya bila TRUST_PROXY=1, karena bila server terbuka langsung ke internet
 * header itu bisa dipalsukan siapa saja untuk menghindari pembatas.
 */
export function clientIp(c, env = process.env) {
  const socket = c.env?.incoming?.socket?.remoteAddress ?? 'unknown'
  if (env.TRUST_PROXY !== '1') return socket
  const h = (name) => c.req.header(name)?.trim()
  return h('cf-connecting-ip') || h('x-real-ip') || h('x-forwarded-for')?.split(',')[0].trim() || socket
}
