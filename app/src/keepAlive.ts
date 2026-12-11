// Menjaga halaman tetap "hidup" saat layar mati/terkunci: audio senyap yang berulang + Media Session,
// sehingga browser menganggap halaman sedang memutar media dan tidak membekukan GPS maupun suara peringatan.
// Tidak ada jaminan penuh di semua HP/browser (iOS paling ketat); solusi pasti butuh aplikasi native.

let audio: HTMLAudioElement | null = null

// WAV mono 8 kHz, 1 detik, hening, dibuat sekali.
function silentWav(): string {
  const rate = 8000
  const n = rate
  const buf = new ArrayBuffer(44 + n)
  const v = new DataView(buf)
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true)
  str(36, 'data'); v.setUint32(40, n, true)
  new Uint8Array(buf, 44).fill(128) // 8-bit PCM: 128 = hening
  let bin = ''
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)))
  return 'data:audio/wav;base64,' + btoa(bin)
}

/** Panggil langsung dari tap pengguna (aturan autoplay browser). */
export function startKeepAlive(onStop?: () => void) {
  if (typeof Audio === 'undefined') return
  if (!audio) {
    audio = new Audio(silentWav())
    audio.loop = true
    audio.volume = 0.01
  }
  // Pelacakan bisa dimulai otomatis tanpa tap (izin lokasi sudah ada): coba lagi pada sentuhan pertama.
  audio.play().catch(() => {
    const retry = () => { if (audio && audio.paused) audio.play().catch(() => {}) }
    document.addEventListener('pointerdown', retry, { once: true })
  })
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: 'Navigasi & peringatan aktif',
      artist: 'Info Satlantas Pringsewu',
      artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
    })
    navigator.mediaSession.playbackState = 'playing'
    if (onStop) navigator.mediaSession.setActionHandler('stop', onStop)
  }
}

export function stopKeepAlive() {
  audio?.pause()
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = 'none'
    navigator.mediaSession.metadata = null
  }
}
