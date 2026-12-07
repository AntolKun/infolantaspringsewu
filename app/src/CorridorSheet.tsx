import { Route, X } from 'lucide-react'
import { STATUS_LABEL, isUnknown, type Corridor, type Status } from './corridor'

export const STATUS_COLOR: Record<Status, string> = { lancar: '#34c759', padat: '#ffb020', macet: '#f1416c', tutup: '#1e1e2d' }
const GRAY = '#9aa0a6'

function ago(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'baru saja'
  if (min < 60) return `${min} menit lalu`
  const h = Math.round(min / 60)
  return h < 24 ? `${h} jam lalu` : `${Math.round(h / 24)} hari lalu`
}

// Info ruas jalan yang diketuk di peta: status terkini, catatan petugas, dan jalur alternatif.
export default function CorridorSheet({ corridor: c, onClose }: { corridor: Corridor; onClose: () => void }) {
  return (
    <div className="anim-up fixed inset-x-0 bottom-0 z-[1300] rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(0,0,0,.18)]">
      <div className="px-5 pt-4 pb-5 safe-b">
        <div className="flex items-start gap-3">
          <span className="mt-1 h-3 w-10 shrink-0 rounded-full" style={{ background: isUnknown(c) ? GRAY : STATUS_COLOR[c.status] }} />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold tracking-wide uppercase" style={{ color: isUnknown(c) ? '#6b7280' : c.status === 'lancar' ? '#1f9d62' : STATUS_COLOR[c.status] }}>
              {isUnknown(c) ? 'Belum dipantau' : STATUS_LABEL[c.status]}
              {c.source === 'otomatis' && <span className="ml-2 font-normal tracking-normal text-gray-500 normal-case">· dari data lalu lintas</span>}
            </div>
            <h2 className="text-lg leading-snug font-semibold text-gray-900">{c.name}</h2>
          </div>
          <button onClick={onClose} aria-label="Tutup" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gray-100 text-gray-700"><X size={18} /></button>
        </div>

        {c.status_note && <p className="mt-3 rounded-xl bg-gray-100 p-3 text-sm text-gray-800">{c.status_note}</p>}
        {c.description && <p className="mt-3 text-sm text-gray-700">{c.description}</p>}
        {c.status !== 'lancar' && c.source === 'manual' && (
          <p className="mt-3 text-xs text-gray-600">Diperbarui {ago(c.status_updated_at)}{c.status_updated_by ? ` oleh ${c.status_updated_by}` : ''}</p>
        )}

        {c.alts.length > 0 && (
          <div className="mt-4">
            <div className="text-xs font-semibold tracking-wide text-gray-600 uppercase">Jalur alternatif</div>
            {c.alts.map((a) => (
              <div key={a.id} className="mt-2 flex items-start gap-3 rounded-xl bg-primary-light p-3">
                <Route size={18} className="mt-0.5 shrink-0 text-primary" />
                <div>
                  <div className="text-sm font-semibold text-gray-900">
                    {a.name}
                    {(a.status !== 'lancar' || isUnknown(a)) && (
                      <span className="ml-2 text-xs font-semibold" style={{ color: isUnknown(a) ? '#6b7280' : STATUS_COLOR[a.status] }}>
                        {isUnknown(a) ? 'belum dipantau' : STATUS_LABEL[a.status]}
                      </span>
                    )}
                  </div>
                  {a.description && <div className="text-sm text-gray-700">{a.description}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
