import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BellRing, LocateFixed, MapPinned, Play, Search, Square, TrafficCone, Volume2, VolumeX } from 'lucide-react'
import { api, type Marker, type Settings } from './api'
import { distance, type Side } from './geofence'
import { fmtDist, fmtTime, prepare, type RouteData } from './route'
import { altForTravel, BLOCKING, STATUS_LABEL, type Corridor } from './corridor'
import { say, stopSpeech, useVoiceStatus } from './speech'
import { useNavigation } from './useNavigation'
import { useGuide } from './useGuide'
import { useDetour } from './useDetour'
import DetourPrompt from './DetourPrompt'
import CorridorSheet from './CorridorSheet'
import MapView, { type Fit, type Fly } from './MapView'
import MarkerSheet from './MarkerSheet'
import AlertBanner from './AlertBanner'
import TurnBanner from './TurnBanner'
import SearchPanel, { type Dest } from './SearchPanel'
import DestinationSheet from './DestinationSheet'

// Tombol demo/simulasi hanya tampil saat pengembangan atau dengan ?demo di alamat.
const DEMO = import.meta.env.DEV || new URLSearchParams(location.search).has('demo')

type LL = { lat: number; lng: number }
type RouteKind = 'gps' | 'demo'

// Jalur alternatif yang menambah lebih dari ini dianggap tidak layak dan tidak ditawarkan.
const MAX_DETOUR_EXTRA = 15_000 // meter

// Pilihan "peringatan aktif" diingat. Izin lokasi dan suara tetap diminta browser, jadi pemulihan otomatis
// hanya terjadi bila izin lokasi sudah pernah diberikan.
const ALERTS_KEY = 'alerts_on'
const alertsWanted = () => { try { return localStorage.getItem(ALERTS_KEY) === '1' } catch { return false } }
const rememberAlerts = (on: boolean) => {
  try { on ? localStorage.setItem(ALERTS_KEY, '1') : localStorage.removeItem(ALERTS_KEY) } catch { /* mode privat: tidak diingat */ }
}

// Lapisan lalu lintas: mati secara bawaan dan hanya diingat bila pengguna menyalakannya (tile baru diminta setelah itu).
const TRAFFIC_KEY = 'traffic_on'
const trafficWanted = () => { try { return localStorage.getItem(TRAFFIC_KEY) === '1' } catch { return false } }
const rememberTraffic = (on: boolean) => {
  try { on ? localStorage.setItem(TRAFFIC_KEY, '1') : localStorage.removeItem(TRAFFIC_KEY) } catch { /* mode privat: tidak diingat */ }
}

export default function App() {
  const [trafficOn, setTrafficOn] = useState(trafficWanted)
  const [markers, setMarkers] = useState<Marker[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loadError, setLoadError] = useState('')
  const [cat, setCat] = useState(0)
  const [selected, setSelected] = useState<Marker | null>(null)
  const [alert, setAlert] = useState<Marker | null>(null)
  const [voice, setVoice] = useState(true)
  const [follow, setFollow] = useState(true)
  const [fly, setFly] = useState<Fly | null>(null)
  const [fit, setFit] = useState<Fit | null>(null)
  const [peek, setPeek] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null)
  const [locError, setLocError] = useState('')
  const voiceStatus = useVoiceStatus()
  const [hideVoiceWarn, setHideVoiceWarn] = useState(false)
  const [tapped, setTapped] = useState(false) // browser baru mengizinkan suara setelah pengguna menyentuh layar sekali

  // tujuan dan rute
  const [searching, setSearching] = useState(false)
  const [dest, setDest] = useState<Dest | null>(null)
  const [route, setRoute] = useState<RouteData | null>(null)
  const [routeKind, setRouteKind] = useState<RouteKind>('gps')
  const [routeStatus, setRouteStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [routeError, setRouteError] = useState('')
  const [guiding, setGuiding] = useState(false)
  const [toast, setToast] = useState('')
  const [corridors, setCorridors] = useState<Corridor[]>([])
  const [selectedCorridor, setSelectedCorridor] = useState<Corridor | null>(null)
  const [candidate, setCandidate] = useState<{ route: RouteData; extra: number } | null>(null)

  useEffect(() => {
    Promise.all([api.markers(), api.settings()])
      .then(([m, s]) => { setMarkers(m); setSettings(s) })
      .catch((e) => setLoadError(e.message))
  }, [])

  // Status koridor diperbarui petugas kapan saja, jadi dimuat ulang tiap menit. Bila isinya sama,
  // referensi lama dipertahankan agar deteksi koridor di rute tidak dihitung ulang tanpa perlu.
  const corridorsJson = useRef('')
  useEffect(() => {
    const load = () => api.corridors().then((list) => {
      const json = JSON.stringify(list)
      if (json !== corridorsJson.current) { corridorsJson.current = json; setCorridors(list) }
    }).catch(() => { /* gagal sementara: pakai data terakhir */ })
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const f = () => setTapped(true)
    window.addEventListener('pointerdown', f, { once: true, capture: true })
    return () => window.removeEventListener('pointerdown', f, { capture: true })
  }, [])

  const voiceRef = useRef(voice)
  voiceRef.current = voice

  const onAlert = useCallback((m: Marker, meters: number) => {
    setAlert(m)
    navigator.vibrate?.([250, 120, 250])
    if (voiceRef.current) say(`Dalam ${Math.max(50, Math.round(meters / 50) * 50)} meter, ada ${m.voice_text || m.title}.`)
  }, [])

  // Tahap 2, saat sudah dekat: sebutkan titik berada di kiri atau kanan jalur.
  const onSide = useCallback((m: Marker, side: Side) => {
    if (voiceRef.current) say(`${m.voice_text || m.title} di sebelah ${side}.`)
  }, [])

  const nav = useNavigation(markers, onAlert, onSide)

  // Pulihkan peringatan dari kunjungan sebelumnya bila izin lokasi sudah diberikan.
  useEffect(() => {
    if (!alertsWanted() || !navigator.permissions?.query) return
    navigator.permissions.query({ name: 'geolocation' })
      .then((s) => { if (s.state === 'granted') nav.startTracking() })
      .catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!alert) return
    const t = setTimeout(() => setAlert(null), 12000)
    return () => clearTimeout(t)
  }, [alert])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 6000)
    return () => clearTimeout(t)
  }, [toast])

  async function computeRoute(origin: LL, kind: RouteKind, refit = true) {
    if (!dest) return
    setRouteStatus('loading')
    setRouteError('')
    try {
      const r = await api.route(origin, dest)
      setRoute(r)
      setRouteKind(kind)
      setRouteStatus('ready')
      if (refit) setFit({ key: `fit-${Date.now()}`, points: r.geometry })
    } catch (e) {
      setRouteStatus('error')
      setRouteError((e as Error).message)
    }
  }

  // Mengakhiri panduan rute saja. Pelacakan GPS dan peringatan marker tetap berjalan.
  const finish = () => {
    if (nav.sim) nav.endSim()
    stopSpeech()
    setGuiding(false)
    setRoute(null)
    setDest(null)
    setRouteStatus('idle')
    setAlert(null)
  }

  const guide = useGuide({
    route,
    active: guiding,
    pos: nav.pos,
    voice,
    say,
    onReroute: () => {
      if (voiceRef.current) say('Anda keluar jalur. Menghitung ulang rute.')
      if (nav.pos) computeRoute(nav.pos, routeKind, false)
    },
    onArrive: () => {
      if (voiceRef.current) say('Anda telah tiba di tujuan')
      finish()
      setToast('Anda telah tiba di tujuan')
    },
  })

  const detour = useDetour({
    prepared: guide.prepared,
    corridors,
    remaining: guide.progress?.remaining ?? null,
    speed: nav.pos?.speed ?? 0,
    guiding,
  })

  // Saat koridor macet akan dilewati: hitung dulu rute lewat jalur alternatif supaya pengguna tahu berapa
  // tambahan jaraknya. Pertanyaan baru muncul (dan diucapkan) setelah rutenya siap. Bila gagal dihitung, atau
  // terlalu jauh memutar, jalur alternatif tidak ditawarkan sama sekali.
  const offer = detour.offer
  const posRef = useRef(nav.pos)
  posRef.current = nav.pos
  const remainingRef = useRef(guide.progress?.remaining ?? 0)
  remainingRef.current = guide.progress?.remaining ?? 0
  useEffect(() => {
    setCandidate(null)
    if (!offer || !dest || !posRef.current) return
    let stale = false
    const before = remainingRef.current
    api.route(posRef.current, dest, altForTravel(offer.corridor, offer.alt, offer.forward))
      .then((r) => {
        if (stale) return
        const extra = r.distance - before
        if (extra > MAX_DETOUR_EXTRA) { detour.dismiss(); return }
        setCandidate({ route: r, extra })
        if (voiceRef.current) {
          const meters = Math.max(100, Math.round(offer.toEntry / 100) * 100)
          const tambahan = extra >= 500 ? ` Jalur alternatif menambah ${fmtDist(extra)}.` : ''
          say(`${fmtDist(meters)} di depan, ${offer.corridor.name} ${STATUS_LABEL[offer.corridor.status]}.${tambahan} Apakah Anda mau menggunakan jalur alternatif?`)
        }
      })
      .catch(() => { if (!stale) detour.dismiss() })
    return () => { stale = true }
  }, [offer]) // eslint-disable-line react-hooks/exhaustive-deps

  // Jawaban YA: pakai rute yang sudah dihitung (instan).
  const takeDetour = () => {
    if (!offer || !candidate) return
    setRoute(candidate.route)
    if (routeKind === 'demo') nav.drive(prepare(candidate.route)) // simulasi melanjutkan di rute baru
    detour.dismiss()
    if (voiceRef.current) say('Mengarahkan ke jalur alternatif')
    setToast(`Lewat ${offer.alt.name}${candidate.extra >= 100 ? ` (+${fmtDist(candidate.extra)})` : ''}`)
  }

  // Peringatan di pratinjau rute: ruas yang tidak lancar dan dilewati rute ini.
  const warnings = detour.found
    .filter((o) => o.corridor.status !== 'lancar')
    .map((o) => `Rute melewati ${o.corridor.name} (${STATUS_LABEL[o.corridor.status]}).${o.corridor.alts.length && BLOCKING.includes(o.corridor.status) ? ' Jalur alternatif tersedia.' : ''}`)

  const enableAlerts = () => {
    if (voice) say('Peringatan aktif. Biarkan layar tetap menyala.') // sekaligus membuka izin suara
    rememberAlerts(true)
    setPeek(null)
    setFollow(true)
    nav.startTracking()
  }

  const disableAlerts = () => {
    rememberAlerts(false)
    nav.stopTracking()
    stopSpeech()
    setAlert(null)
  }

  const pickDest = (d: Dest) => {
    setSearching(false)
    setSelected(null)
    setSelectedCorridor(null)
    setAlert(null)
    setDest(d)
    setRoute(null)
    setRouteStatus('idle')
    setRouteError('')
    setFly({ lat: d.lat, lng: d.lng, key: `d-${Date.now()}` })
  }

  const routeFromMe = () => {
    const have = nav.pos ?? peek
    if (have) return computeRoute(have, 'gps')
    setRouteStatus('loading')
    navigator.geolocation?.getCurrentPosition(
      (g) => {
        const p = { lat: g.coords.latitude, lng: g.coords.longitude, accuracy: g.coords.accuracy }
        setPeek(p)
        computeRoute(p, 'gps')
      },
      () => { setRouteStatus('error'); setRouteError('Lokasi tidak tersedia. Periksa izin lokasi.') },
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const startGuide = () => {
    if (!guide.prepared) return
    if (voice) say('Navigasi dimulai')
    setPeek(null)
    setSelected(null)
    setFollow(true)
    setGuiding(true)
    if (routeKind === 'demo') nav.drive(guide.prepared)
    else if (!nav.tracking) { rememberAlerts(true); nav.startTracking() }
  }

  const categories = useMemo(() => {
    const seen = new Map<number, { id: number; name: string; icon: string; color: string }>()
    markers.forEach((m) => seen.set(m.category_id, { id: m.category_id, name: m.category_name, icon: m.icon, color: m.color }))
    return [...seen.values()]
  }, [markers])

  const shown = cat ? markers.filter((m) => m.category_id === cat) : markers
  const me = nav.pos ?? (peek ? { ...peek } : null)

  const nearest = useMemo(() => {
    if (!nav.pos || !markers.length) return null
    return markers
      .map((m) => ({ m, d: distance(nav.pos!, m) }))
      .sort((a, b) => a.d - b.d)[0]
  }, [nav.pos, markers])

  const locate = () => {
    setLocError('')
    if (nav.active) { setFollow(true); return }
    navigator.geolocation?.getCurrentPosition(
      (g) => {
        const p = { lat: g.coords.latitude, lng: g.coords.longitude, accuracy: g.coords.accuracy }
        setPeek(p)
        setFly({ lat: p.lat, lng: p.lng, key: `loc-${Date.now()}` })
      },
      () => setLocError('Lokasi tidak tersedia. Periksa izin lokasi.'),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const demo = () => {
    if (!settings) return
    const c = { lat: settings.center_lat, lng: settings.center_lng }
    const from = [...markers].sort((a, b) => distance(c, a) - distance(c, b))[0]
    setSelected(null)
    setFollow(true)
    if (voice) say('Demo dimulai')
    nav.demo(from)
  }

  if (loadError) return <p className="p-6 text-danger">{loadError}. Coba muat ulang halaman.</p>
  if (!settings) return <p className="p-6 text-gray-600">Memuat peta…</p>

  // tombol hanya ada bila admin menyalakan layer dan server punya key; pilihan pengguna dicatat terpisah
  const trafficAvailable = settings.traffic_layer === 'on' && !!settings.traffic_ready
  const showTraffic = trafficAvailable && trafficOn
  const toggleTraffic = () => { const next = !trafficOn; setTrafficOn(next); rememberTraffic(next) }

  const speedKmh = nav.pos?.speed != null ? Math.round(nav.pos.speed * 3.6) : null
  const showDest = !!dest && !guiding && !selected && !selectedCorridor
  const showCorridor = !!selectedCorridor && !guiding && !selected && !dest
  const hideControls = !!selected || showDest || showCorridor
  const p = guide.progress
  const ending = guiding || nav.sim // kartu status punya tombol "Selesai" (bukan "Matikan peringatan")

  const voiceButton = (
    <button onClick={() => { setVoice(!voice); if (voice) stopSpeech() }} aria-label={voice ? 'Matikan suara' : 'Nyalakan suara'}
      className={`pointer-events-auto grid h-11 w-11 shrink-0 place-items-center rounded-full shadow-lg ${voice ? 'bg-white text-primary' : 'bg-gray-800 text-white'}`}>
      {voice ? <Volume2 size={20} /> : <VolumeX size={20} />}
    </button>
  )

  return (
    <div className="relative h-full w-full">
      <MapView
        settings={settings}
        traffic={showTraffic}
        onTrafficError={() => {
          setTrafficOn(false)
          setToast('Lalu lintas sementara tidak tersedia')
          setTimeout(() => setToast(''), 4000)
        }}
        markers={shown}
        selected={selected}
        pos={me}
        follow={follow && nav.active}
        fly={fly}
        fit={fit}
        route={route?.geometry ?? null}
        dest={dest}
        corridors={corridors}
        selectedCorridor={showCorridor ? selectedCorridor : null}
        onCorridor={(c) => { if (!guiding) { setSelectedCorridor(c); setSelected(null); setAlert(null) } }}
        onSelect={(m) => { setSelected(m); setSelectedCorridor(null); setFollow(false); setFly({ lat: m.lat, lng: m.lng, key: `m-${m.id}-${Date.now()}` }) }}
        onUserDrag={() => setFollow(false)}
        onMapClick={nav.sim && !guiding ? (lat, lng) => nav.simMove(lat, lng) : undefined}
        onLongPress={guiding ? undefined : (lat, lng) => pickDest({ lat, lng, label: 'Titik di peta' })}
      />

      {!guiding && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[1100] safe-t px-3">
          <div className="flex items-center gap-2">
            <button onClick={() => setSearching(true)} aria-label="Cari tempat"
              className="pointer-events-auto flex h-11 min-w-0 flex-1 items-center gap-3 rounded-full bg-white pr-4 pl-3 text-left shadow-lg">
              <MapPinned size={20} className="shrink-0 text-primary" />
              <span className="truncate text-[15px] text-gray-600">Cari tempat di Lampung</span>
              <Search size={18} className="ml-auto shrink-0 text-gray-600" />
            </button>
            {voiceButton}
          </div>

          {categories.length > 1 && (
            <div className="no-scrollbar pointer-events-auto -mx-3 mt-3 flex gap-2 overflow-x-auto px-3 pb-1">
              {[{ id: 0, name: 'Semua', icon: '', color: '' }, ...categories].map((c) => (
                <button key={c.id} onClick={() => setCat(c.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold shadow ${cat === c.id ? 'bg-ink text-white' : 'bg-white text-gray-800'}`}>
                  {c.icon && <span>{c.icon}</span>}{c.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {guiding && p && <TurnBanner step={p.step} toNext={p.toNext} offRoute={p.off > 40} />}
      {toast && <div className="anim-down fixed inset-x-6 top-4 z-[1600] rounded-2xl bg-success px-4 py-3 text-center font-semibold text-white shadow-xl">{toast}</div>}

      {alert && <AlertBanner marker={alert} lowered={guiding} onClose={() => setAlert(null)} onOpen={() => { setSelected(alert); setAlert(null) }} />}
      {selected && (
        <MarkerSheet
          marker={selected}
          onClose={() => setSelected(null)}
          onNavigate={() => pickDest({ lat: selected.lat, lng: selected.lng, label: selected.title })}
        />
      )}
      {showCorridor && selectedCorridor && <CorridorSheet corridor={selectedCorridor} onClose={() => setSelectedCorridor(null)} />}
      {guiding && offer && candidate && <DetourPrompt offer={offer} extra={candidate.extra} onYes={takeDetour} onNo={detour.dismiss} />}
      {showDest && dest && (
        <DestinationSheet
          dest={dest}
          route={route}
          status={routeStatus}
          error={routeError}
          demo={DEMO}
          demoRoute={routeKind === 'demo'}
          warnings={warnings}
          onRouteFromMe={routeFromMe}
          onRouteFromDemo={() => computeRoute({ lat: settings.center_lat, lng: settings.center_lng }, 'demo')}
          onStart={startGuide}
          onClose={() => { setDest(null); setRoute(null); setRouteStatus('idle') }}
        />
      )}
      {searching && (
        <SearchPanel
          near={me ?? { lat: settings.center_lat, lng: settings.center_lng }}
          onPick={pickDest}
          onClose={() => setSearching(false)}
        />
      )}

      {!hideControls && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[1100] px-3 safe-b">
          <div className="pointer-events-auto mb-3 flex flex-col items-end gap-2">
            {locError && <p className="rounded-xl bg-danger-light px-3 py-2 text-sm text-danger shadow">{locError}</p>}
            {voice && !hideVoiceWarn && (voiceStatus === 'missing' || voiceStatus === 'unsupported') && (
              <div role="status" className="self-stretch rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 shadow-lg">
                <p className="font-semibold">
                  {voiceStatus === 'unsupported' ? 'Browser ini tidak mendukung suara' : 'Suara bahasa Indonesia belum terpasang di HP ini'}
                </p>
                <p className="mt-1">
                  {voiceStatus === 'unsupported'
                    ? 'Peringatan tetap muncul di layar.'
                    : 'Peringatan tetap muncul di layar, tapi suaranya mungkin tidak jelas. Pasang lewat Pengaturan → Bahasa & input → Output text-to-speech → Google.'}
                </p>
                <div className="mt-3 flex gap-2">
                  {voiceStatus === 'missing' && (
                    <button onClick={() => say('Tes suara peringatan')} className="rounded-lg bg-amber-200 px-3 py-1.5 text-xs font-semibold">Tes suara</button>
                  )}
                  <button onClick={() => setHideVoiceWarn(true)} className="rounded-lg px-3 py-1.5 text-xs font-semibold underline">Tutup</button>
                </div>
              </div>
            )}
            {guiding && voiceButton}
            {trafficAvailable && (
              <button onClick={toggleTraffic} aria-label={trafficOn ? 'Matikan lalu lintas' : 'Tampilkan lalu lintas'} aria-pressed={trafficOn}
                className={`flex h-12 items-center gap-2 rounded-full pr-4 pl-3 text-sm font-semibold shadow-lg ${trafficOn ? 'bg-primary text-white' : 'bg-white text-gray-800'}`}>
                <TrafficCone size={20} /> Lalu lintas
              </button>
            )}
            <button onClick={locate} aria-label="Lokasi saya"
              className={`grid h-12 w-12 place-items-center rounded-full bg-white shadow-lg ${nav.active && follow ? 'text-primary' : 'text-gray-700'}`}>
              <LocateFixed size={22} />
            </button>
          </div>

          {!nav.active ? (
            <div className="pointer-events-auto rounded-2xl bg-white p-4 shadow-xl">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-light text-primary"><BellRing size={22} /></span>
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Aktifkan peringatan</h2>
                  <p className="mt-0.5 text-sm leading-snug text-gray-600">
                    Dapat peringatan suara saat mendekati titik rawan dan pos pengamanan selama berkendara. Biarkan layar tetap menyala.
                  </p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button onClick={enableAlerts} className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-primary text-base font-semibold text-white active:bg-primary-active">
                  <BellRing size={20} /> Aktifkan Peringatan
                </button>
                {DEMO && (
                  <button onClick={demo} disabled={!markers.length}
                    className="flex h-14 items-center gap-1.5 rounded-2xl bg-gray-100 px-4 text-sm font-semibold text-gray-800 disabled:opacity-50">
                    <Play size={16} /> Demo
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="pointer-events-auto rounded-2xl bg-white p-4 shadow-xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-success" />
                  </span>
                  {nav.sim ? 'Mode simulasi' : guiding ? 'Navigasi aktif' : 'Peringatan aktif'}
                </div>
                <div className="text-sm text-gray-600">
                  {nav.pos ? <><b className="text-lg text-gray-900">{speedKmh ?? 0}</b> km/j</> : 'Menunggu GPS…'}
                </div>
              </div>

              {guiding && route && p && (
                <div className="mt-3 flex items-center justify-between rounded-xl bg-primary-light px-4 py-3 text-sm text-gray-700">
                  <span>Sisa <b className="text-gray-900">{fmtDist(p.remaining)}</b></span>
                  <span><b className="text-gray-900">{fmtTime((route.duration * p.remaining) / Math.max(route.distance, 1))}</b> lagi</span>
                </div>
              )}

              {nearest && (
                <div className="mt-3 flex items-center gap-3 rounded-xl bg-gray-100 p-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xl" style={{ background: nearest.m.color }}>{nearest.m.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-gray-900">{nearest.m.title}</div>
                    <div className="text-xs text-gray-600">Titik terdekat</div>
                  </div>
                  <div className="text-right text-sm font-bold text-gray-900">{fmtDist(nearest.d)}</div>
                </div>
              )}

              {nav.error && <p className="mt-3 rounded-xl bg-danger-light p-3 text-sm text-danger">{nav.error}</p>}
              {voice && !tapped && !nav.sim && (
                <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Ketuk layar sekali agar suara peringatan aktif.</p>
              )}
              <p className="mt-3 text-xs text-gray-600">
                {guiding && nav.sim ? 'Simulasi mengemudi menyusuri rute.' : nav.sim ? 'Tap peta untuk memindahkan posisi.' : 'Peringatan suara aktif selama halaman ini terbuka dan layar menyala.'}
              </p>

              {ending ? (
                <button onClick={finish} className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-danger-light text-sm font-semibold text-danger active:bg-danger active:text-white">
                  <Square size={16} /> Selesai
                </button>
              ) : (
                <button onClick={disableAlerts} className="mt-3 flex h-11 w-full items-center justify-center rounded-xl bg-gray-100 text-sm font-semibold text-gray-700">
                  Matikan peringatan
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
