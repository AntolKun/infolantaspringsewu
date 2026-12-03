import { useCallback, useEffect, useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { api, type Category, type CategoryInput } from '../api'
import { Page } from '../Layout'

const EMOJI = ['⚠️', '🚦', '👮', '🏥', '☕', '⛽', '➕', '🚧', '🚑', '🅿️', '🛑', '🏍️', '🌉', '🔥', 'ℹ️', '🚔']

type Editing = { id?: number; data: CategoryInput }

export default function Categories() {
  const [cats, setCats] = useState<Category[]>([])
  const [counts, setCounts] = useState<Record<number, number>>({})
  const [editing, setEditing] = useState<Editing | null>(null)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [c, m] = await Promise.all([api.categories(), api.markers()])
      setCats(c)
      const n: Record<number, number> = {}
      m.forEach((x) => { n[x.category_id] = (n[x.category_id] ?? 0) + 1 })
      setCounts(n)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const open = (e: Editing) => { setFormError(''); setEditing(e) }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!editing) return
    setBusy(true)
    setFormError('')
    try {
      if (editing.id) await api.updateCategory(editing.id, editing.data)
      else await api.createCategory(editing.data)
      setEditing(null)
      load()
    } catch (err) {
      setFormError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(c: Category) {
    if (!confirm(`Hapus kategori "${c.name}"?`)) return
    try {
      await api.removeCategory(c.id)
      setError('')
      load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const patch = (p: Partial<CategoryInput>) => editing && setEditing({ ...editing, data: { ...editing.data, ...p } })

  return (
    <Page
      title="Kategori"
      subtitle="Jenis marker beserta warna dan ikonnya di peta"
      actions={
        <button onClick={() => open({ data: { name: '', color: '#009ef7', icon: '📍' } })} className="btn btn-primary">
          <Plus size={16} /> Tambah Kategori
        </button>
      }
    >
      {error && <p className="mb-4 rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}

      <div className="card overflow-hidden">
        <div className="card-header"><h2 className="card-title">Daftar Kategori <span className="badge badge-gray ml-2">{cats.length}</span></h2></div>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr><th className="w-24">Tampilan</th><th>Nama</th><th>Jumlah marker</th><th className="text-right">Aksi</th></tr>
            </thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.id}>
                  <td><span className="grid h-10 w-10 place-items-center rounded-lg" style={{ background: c.color }}>{c.icon}</span></td>
                  <td className="font-semibold text-gray-900">{c.name}</td>
                  <td><span className={`badge ${counts[c.id] ? 'badge-primary' : 'badge-gray'}`}>{counts[c.id] ?? 0} marker</span></td>
                  <td>
                    <div className="flex justify-end gap-2">
                      <button onClick={() => open({ id: c.id, data: { name: c.name, color: c.color, icon: c.icon } })}
                        className="btn btn-light-primary btn-sm"><Pencil size={14} /> Edit</button>
                      <button onClick={() => remove(c)} className="btn btn-light-danger btn-sm"><Trash2 size={14} /> Hapus</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[2000] grid place-items-center bg-black/50 p-4" onClick={() => setEditing(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="card w-full max-w-md shadow-xl">
            <div className="card-header"><h2 className="card-title">{editing.id ? 'Edit Kategori' : 'Kategori Baru'}</h2></div>
            <div className="card-body space-y-4">
              <div>
                <label className="label">Nama</label>
                <input className="input" value={editing.data.name} maxLength={40} autoFocus required onChange={(e) => patch({ name: e.target.value })} />
              </div>
              <div className="flex items-end gap-3">
                <div>
                  <label className="label">Warna</label>
                  <input type="color" value={editing.data.color} onChange={(e) => patch({ color: e.target.value })}
                    className="h-[42px] w-16 cursor-pointer rounded-md border border-gray-300 bg-white p-1" />
                </div>
                <div className="flex-1">
                  <label className="label">Ikon (emoji)</label>
                  <input className="input" value={editing.data.icon} required onChange={(e) => patch({ icon: e.target.value })} />
                </div>
                <span className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-lg" style={{ background: editing.data.color }}>{editing.data.icon}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EMOJI.map((e) => (
                  <button type="button" key={e} onClick={() => patch({ icon: e })}
                    className="h-9 w-9 rounded-md border border-gray-300 hover:border-primary hover:bg-primary-light">{e}</button>
                ))}
              </div>
              {formError && <p className="rounded-md bg-danger-light p-3 text-sm text-danger">{formError}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-200 px-6 py-4">
              <button type="button" onClick={() => setEditing(null)} className="btn btn-light">Batal</button>
              <button disabled={busy} className="btn btn-primary">{busy ? 'Menyimpan…' : 'Simpan'}</button>
            </div>
          </form>
        </div>
      )}
    </Page>
  )
}
