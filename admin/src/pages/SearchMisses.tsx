import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { api, type SearchMiss } from '../api'
import { Page } from '../Layout'

const fmt = (iso: string) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function SearchMisses() {
  const [rows, setRows] = useState<SearchMiss[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => api.searchMisses().then((r) => { setRows(r); setError('') }).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const remove = (q?: string) => {
    if (!q && !confirm('Hapus semua catatan pencarian gagal?')) return
    api.clearSearchMisses(q).then(load).catch((e) => setError(e.message))
  }

  return (
    <Page
      title="Pencarian Gagal"
      subtitle="Kata yang dicari pengguna tapi tidak ketemu. Yang paling sering muncul ada di atas."
      actions={rows?.length ? <button onClick={() => remove()} className="btn btn-light-danger btn-sm"><Trash2 size={14} /> Hapus semua</button> : undefined}
    >
      {error && <p className="mb-4 rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
      <section className="card">
        <div className="card-body">
          {rows && rows.length === 0 && <p className="text-sm text-gray-600">Belum ada pencarian yang gagal.</p>}
          {rows && rows.length > 0 && (
            <table className="tbl">
              <thead><tr><th>Kata dicari</th><th>Berapa kali</th><th>Terakhir</th><th className="text-right">Aksi</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.q}>
                    <td className="font-medium text-gray-900">{r.q}</td>
                    <td>{r.hits}×</td>
                    <td className="text-gray-600">{fmt(r.last_at)}</td>
                    <td>
                      <div className="flex justify-end gap-2">
                        <Link to="/marker" className="btn btn-light-primary btn-sm">Tambah marker</Link>
                        <button onClick={() => remove(r.q)} aria-label="Hapus" className="btn btn-light-danger btn-sm px-2"><Trash2 size={14} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-4 text-xs text-gray-500">
            Awalan yang masih diketik ("kat", "kate") tidak dicatat berulang. Tempat yang ditambahkan sebagai marker akan muncul di pencarian,
            tapi marker memicu peringatan suara saat pengguna mendekat.
          </p>
        </div>
      </section>
    </Page>
  )
}
