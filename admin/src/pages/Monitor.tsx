import { useCallback, useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react'
import { api, type Health, type MonitorComponent, type MonitorData } from '../api'
import { Page } from '../Layout'

const TXT: Record<Health, string> = { ok: 'Normal', warn: 'Peringatan', down: 'Bermasalah' }
const BADGE: Record<Health, string> = { ok: 'badge-success', warn: 'badge-warning', down: 'badge-danger' }
const BAR: Record<Health | 'none', string> = { ok: 'bg-success', warn: 'bg-warning', down: 'bg-danger', none: 'bg-gray-300' }

const pct = (v: number | null) => (v == null ? '–' : `${(v * 100).toFixed(v >= 0.9995 ? 0 : 1)}%`)

function Strip({ c, now }: { c: MonitorComponent; now: number }) {
  const bucket = 15 * 60_000
  const end = Math.floor(now / bucket) * bucket + bucket
  return (
    <div className="flex h-7 items-end gap-px" role="img" aria-label="Riwayat 24 jam">
      {c.strip.map((s, i) => {
        const from = new Date(end - (c.strip.length - i) * bucket)
        const t = from.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        return <span key={i} title={`${t} · ${s === 'none' ? 'tidak ada data' : TXT[s]}`} className={`h-full flex-1 rounded-[1px] ${BAR[s]} ${s === 'none' ? 'opacity-60' : ''}`} />
      })}
    </div>
  )
}

export default function Monitor() {
  const [data, setData] = useState<MonitorData | null>(null)
  const [error, setError] = useState('')
  const [updated, setUpdated] = useState<Date | null>(null)

  const load = useCallback(
    () => api.monitor().then((d) => { setData(d); setUpdated(new Date()); setError('') }).catch((e) => setError(e.message)),
    [],
  )
  useEffect(() => {
    load()
    const t = setInterval(load, 30_000)
    return () => clearInterval(t)
  }, [load])

  const problems = data?.components.filter((c) => c.status !== 'ok') ?? []
  const Overall = data?.overall === 'down' ? CircleAlert : data?.overall === 'warn' ? TriangleAlert : CircleCheck
  const tone = data?.overall === 'down' ? 'bg-danger-light text-danger' : data?.overall === 'warn' ? 'bg-warning-light text-warning-text' : 'bg-success-light text-success-text'

  return (
    <Page title="Pemantauan" subtitle={updated ? `Diperbarui ${updated.toLocaleTimeString('id-ID')} · otomatis tiap 30 detik` : 'Memuat…'}>
      {error && <p className="mb-4 rounded-md bg-danger-light p-3 text-sm text-danger">Gagal memuat: {error}</p>}

      {data && (
        <>
          <section className={`mb-6 flex items-center gap-4 rounded-lg p-5 ${tone}`}>
            <Overall size={32} className="shrink-0" />
            <div>
              <div className="text-lg font-semibold">
                {data.overall === 'ok' ? 'Semua layanan normal' : data.overall === 'warn' ? 'Ada peringatan' : 'Ada layanan bermasalah'}
              </div>
              {problems.length > 0 && <div className="text-sm">{problems.map((c) => c.label).join(' · ')}</div>}
            </div>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            {data.components.map((c) => (
              <section key={c.id} className="card">
                <div className="card-body space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-gray-900">{c.label}</h2>
                      <p className="mt-0.5 text-sm text-gray-600">{c.detail || '—'}</p>
                    </div>
                    <span className={`badge shrink-0 ${BADGE[c.status]}`}>{TXT[c.status]}</span>
                  </div>
                  <Strip c={c} now={new Date(data.now).getTime()} />
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span>24 jam lalu</span><span>sekarang</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 border-t border-dashed border-gray-300 pt-3 text-sm">
                    <div><div className="text-xs text-gray-500">Uptime 24 jam</div><div className="font-semibold text-gray-900">{pct(c.uptime24)}</div></div>
                    <div><div className="text-xs text-gray-500">Uptime 7 hari</div><div className="font-semibold text-gray-900">{pct(c.uptime7)}</div></div>
                    <div><div className="text-xs text-gray-500">Respons</div><div className="font-semibold text-gray-900">{c.ms == null ? '–' : `${c.ms} ms`}</div></div>
                  </div>
                </div>
              </section>
            ))}
          </div>

          <section className="card mt-6">
            <div className="card-header"><h2 className="card-title">Pemantau dari luar</h2></div>
            <div className="card-body space-y-3 text-sm text-gray-700">
              <p>
                Halaman ini dijalankan oleh server itu sendiri, jadi <b>kalau seluruh server mati, halaman ini tidak bisa memberi tahu</b> (jeda tanpa data dihitung sebagai tidak aktif).
                Untuk itu pasang layanan pemantau dari luar (mis. UptimeRobot, gratis) yang memeriksa alamat ini tiap beberapa menit dan mengirim email atau notifikasi saat gagal:
              </p>
              <code className="block rounded-md bg-gray-100 px-3 py-2 text-gray-900">{location.origin}/api/health</code>
              <p className="text-xs text-gray-500">Alamat ini terbuka tanpa login dan hanya menjawab {'{"ok":true}'} bila database hidup.</p>
            </div>
          </section>
        </>
      )}
    </Page>
  )
}
