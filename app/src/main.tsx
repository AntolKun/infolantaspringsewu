import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)

// Splash (dibuat di index.html): wajib tampil setiap aplikasi dibuka atau dimuat ulang, tanpa bisa dilewati.
// Lamanya diatur di sini (milidetik), dihitung sejak halaman mulai dibuka.
const SPLASH_MS = 3500
const splash = document.getElementById('splash')
if (splash) {
  const wait = Math.max(0, SPLASH_MS - performance.now())
  setTimeout(() => {
    splash.classList.add('hide')
    setTimeout(() => splash.remove(), 500)
  }, wait)
}

// PWA: hanya di produksi (di dev, service worker mengganggu hot reload)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
}
