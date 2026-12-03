import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, DatabaseBackup, RotateCcw, ShieldAlert, Trash2, Upload } from 'lucide-react'
import { api, type BackupItem } from '../api'
import { Page } from '../Layout'

const CONFIRM_WORD = 'PULIHKAN'
const KIND: Record<BackupItem['kind'], { label: string; badge: string }> = {
  otomatis: { label: 'Otomatis', badge: 'badge-primary' },
  manual: { label: 'Manual', badge: 'badge-success' },
  'sebelum-pulih': { label: 'Sebelum pemulihan', badge: 'badge-warning' },
}

const fmtSize = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`)
const fmtTime = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
function ago(iso: string) {
  const h = (Date.now() - new Date(iso).getTime()) / 3600_000
  return h < 1 ? 'kurang dari 1 jam lalu' : h < 48 ? `${Math.round(h)} jam lalu` : `${Math.round(h / 24)} hari lalu`
}

// Sumber pemulihan: backup yang tersimpan di server, atau file yang diunggah.
type Target = { kind: 'stored'; item: BackupItem } | { kind: 'upload'; file: File }

function RestoreDialog({ target, onClose, onDone }: { target: Target; onClose: () => void; onDone: (msg: string) => void }) {
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const what = target.kind === 'stored' ? `backup ${fmtTime(target.item.at)}` : `file "${target.file.name}"`

  async function go() {
    setBusy(true)
    setError('')
    try {
      const r = target.kind === 'stored' ? await api.restoreBackup(target.item.name, word) : await api.restoreUpload(target.file, word)
      onDone(`Pemulihan berhasil: ${r.counts.markers} marker, ${r.counts.categories} kategori, ${r.counts.corridors} koridor, ${r.counts.alt_routes} jalur alternatif, ${r.photos} foto.`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] grid place-items-center bg-black/50 p-4" onClick={() => !busy && onClose()}>
      <div onClick={(e) => e.stopPropagation()} className="card w-full max-w-md shadow-xl">
        <div className="card-header"><h2 className="card-title flex items-center gap-2 text-danger"><ShieldAlert size={18} /> Pulihkan dari {what}?</h2></div>
        <div className="card-body space-y-4 text-sm text-gray-700">
          <p>Seluruh data saat ini <b>diganti</b> dengan isi backup: marker, kategori, koridor, jalur alternatif, pengaturan, foto, <b>dan akun admin</b> (termasuk password-nya pada saat backup dibuat).</p>
          <p>Sebelum memulihkan, sistem otomatis membuat backup dari keadaan sekarang (jenis "Sebelum pemulihan") sehingga bisa dibatalkan.</p>
          <div>
            <label className="label">Ketik <b>{CONFIRM_WORD}</b> untuk melanjutkan</label>
            <input className="input" value={word} onChange={(e) => setWord(e.target.value)} autoFocus placeholder={CONFIRM_WORD} />
          </div>
          {error && <p className="rounded-md bg-danger-light p-3 text-danger">{error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-gray-200 px-6 py-4">
          <button onClick={onClose} disabled={busy} className="btn btn-light">Batal</button>
          <button onClick={go} disabled={busy || word !== CONFIRM_WORD} className="btn bg-danger text-white hover:bg-danger-active">{busy ? 'Memulihkan…' : 'Pulihkan'}</button>
        </div>
      </div>
    </div>
  )
}

export default function Backup() {
  const [items, setItems] = useState<BackupItem[]>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [target, setTarget] = useState<Target | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(() => api.backups().then((l) => { setItems(l); setLoaded(true) }).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  async function create() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const b = await api.createBackup()
      setNotice(`Backup dibuat (${fmtSize(b.size)}).`)
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(b: BackupItem) {
    if (!confirm(`Hapus backup ${fmtTime(b.at)}? Tidak bisa dibatalkan.`)) return
    try {
      await api.removeBackup(b.name)
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const latest = items.find((b) => b.kind !== 'sebelum-pulih')
  const stale = latest ? Date.now() - new Date(latest.at).getTime() > 26 * 3600_000 : true

  return (
    <Page title="Backup" subtitle="Cadangan data dan foto, otomatis tiap 24 jam">
      {error && <p className="mb-4 rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
      {notice && <p className="mb-4 rounded-md bg-success-light p-3 text-sm text-success-text">{notice}</p>}

      <section className="card mb-6">
        <div className="card-body flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-lg ${loaded && stale ? 'bg-warning-light text-warning-text' : 'bg-success-light text-success-text'}`}><DatabaseBackup size={22} /></span>
            <div>
              <div className="font-semibold text-gray-900">
                {!loaded ? 'Memuat…' : latest ? `Backup terakhir ${ago(latest.at)}` : 'Belum ada backup'}
              </div>
              <p className="mt-0.5 text-sm text-gray-500">
                {latest ? fmtTime(latest.at) : 'Backup otomatis pertama dibuat sebentar setelah server berjalan.'}
                {loaded && latest && stale && <span className="ml-2 text-warning-text">· lebih dari 26 jam, periksa penjadwal</span>}
              </p>
            </div>
          </div>
          <button onClick={create} disabled={busy} className="btn btn-primary">{busy ? 'Membuat…' : 'Buat backup sekarang'}</button>
        </div>
        <div className="border-t border-gray-200 px-6 py-4 text-xs text-gray-600">
          Isi backup: semua data (marker, kategori, koridor, jalur alternatif, pengaturan, akun admin) dan foto marker. 14 backup otomatis terakhir disimpan.
          Berkas backup memuat password admin yang di-hash, jadi simpan dengan aman. <b>Salin berkala ke tempat lain</b> (komputer atau penyimpanan terpisah): backup di server yang sama tidak menyelamatkan bila server itu sendiri rusak.
        </div>
      </section>

      <section className="card overflow-hidden">
        <div className="card-header"><h2 className="card-title">Daftar backup <span className="badge badge-gray ml-2">{items.length}</span></h2></div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Waktu</th><th>Jenis</th><th>Ukuran</th><th className="text-right">Aksi</th></tr></thead>
            <tbody>
              {items.map((b) => (
                <tr key={b.name}>
                  <td>
                    <div className="font-semibold text-gray-900">{fmtTime(b.at)}</div>
                    <div className="text-xs text-gray-500">{b.name}</div>
                  </td>
                  <td><span className={`badge ${KIND[b.kind].badge}`}>{KIND[b.kind].label}</span></td>
                  <td className="text-gray-600">{fmtSize(b.size)}</td>
                  <td>
                    <div className="flex justify-end gap-2">
                      <a href={`/api/backups/${b.name}/download`} className="btn btn-light-primary btn-sm"><Download size={14} /> Unduh</a>
                      <button onClick={() => setTarget({ kind: 'stored', item: b })} className="btn btn-light btn-sm"><RotateCcw size={14} /> Pulihkan</button>
                      <button onClick={() => remove(b)} aria-label="Hapus" className="btn btn-light-danger btn-sm px-2"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {loaded && !items.length && <tr><td colSpan={4} className="p-6 text-center text-gray-500">Belum ada backup.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card mt-6">
        <div className="card-header"><h2 className="card-title">Pulihkan dari file</h2></div>
        <div className="card-body flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-sm text-gray-600">Untuk memindahkan data ke server baru atau pemulihan darurat: unggah berkas backup (.zip) yang pernah diunduh dari sini.</p>
          <button onClick={() => fileInput.current?.click()} className="btn btn-light"><Upload size={16} /> Pilih file backup…</button>
          <input ref={fileInput} type="file" accept=".zip,application/zip" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) setTarget({ kind: 'upload', file: f }); e.target.value = '' }} />
        </div>
      </section>

      {target && (
        <RestoreDialog
          target={target}
          onClose={() => setTarget(null)}
          onDone={(msg) => { setTarget(null); setNotice(msg + ' Halaman dimuat ulang…'); setTimeout(() => location.reload(), 2500) }}
        />
      )}
    </Page>
  )
}
