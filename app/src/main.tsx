import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)

// Splash (dibuat di index.html): tampil sebentar saat aplikasi dibuka, lalu memudar. Ketuk untuk melewatinya.
// Sekali per sesi: memuat ulang halaman di tengah pemakaian tidak menampilkannya lagi.
const splash = document.getElementById('splash')
if (splash) {
  const seen = sessionStorage.getItem('splash_seen') === '1'
  const close = () => {
    splash.classList.add('hide')
    setTimeout(() => splash.remove(), 500)
    try { sessionStorage.setItem('splash_seen', '1') } catch { /* mode pribadi: abaikan */ }
  }
  if (seen) splash.remove()
  else {
    splash.addEventListener('pointerdown', close, { once: true })
    setTimeout(close, 1800)
  }
}

// PWA: hanya di produksi (di dev, service worker mengganggu hot reload)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
