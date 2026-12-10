// Service worker sederhana: membuat aplikasi bisa dipasang (PWA) dan membuka cangkangnya saat sinyal putus.
// Sengaja TIDAK menyimpan /api, peta (/tiles), dan foto: status jalan, rute, dan lalu lintas harus selalu segar.
const CACHE = 'lilin-shell-v2'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // tile peta pihak luar, dsb: biarkan langsung ke jaringan

  // Halaman: jaringan dulu (selalu versi terbaru setelah deploy), cangkang tersimpan bila offline
  if (req.mode === 'navigate') {
    if (url.pathname.startsWith('/admin')) return // admin tidak ikut
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)) }
          return res
        })
        .catch(() => caches.match('/').then((r) => r ?? Response.error())),
    )
    return
  }

  // Berkas /assets/ bernama dengan hash isinya, jadi aman disimpan permanen
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.match(req).then((hit) => hit ?? fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
        return res
      })),
    )
  }
  // lainnya (/api, /tiles, /uploads): tidak disentuh
})
