import { useState } from 'react'
import { ArrowLeft, ImagePlus, Trash2, Volume2, X } from 'lucide-react'
import { api, type Category, type Img, type Marker, type MarkerInput } from './api'
import { parseCoords } from './coords'

type Props = {
  id?: number
  data: MarkerInput
  images: Img[]
  categories: Category[]
  onChange: (d: MarkerInput) => void
  onLocate: (lat: number, lng: number) => void
  onSaved: (m: Marker) => void
  onCancel: () => void
  onDeleted: () => void
}

export default function MarkerForm({ id, data, images: initImages, categories, onChange, onLocate, onSaved, onCancel, onDeleted }: Props) {
  const [images, setImages] = useState(initImages)
  const [paste, setPaste] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const set = <K extends keyof MarkerInput>(k: K, v: MarkerInput[K]) => onChange({ ...data, [k]: v })
  const num = (v: string) => (v === '' ? NaN : Number(v))
  const pasted = parseCoords(paste)

  function onPaste(text: string) {
    setPaste(text)
    const c = parseCoords(text)
    if (!c) return
    onChange({ ...data, ...c })
    onLocate(c.lat, c.lng)
  }

  // geser peta ke koordinat yang diketik manual setelah selesai mengetik
  const locate = () => {
    if (Number.isFinite(data.lat) && Number.isFinite(data.lng)) onLocate(data.lat, data.lng)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    let m: Marker
    try {
      m = id ? await api.update(id, data) : await api.create(data)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
      return
    }
    if (files.length) {
      try {
        m = await api.addImages(m.id, files)
      } catch (err) {
        alert(`Marker tersimpan, tetapi gambar gagal diunggah: ${(err as Error).message}\nBuka marker lagi untuk menambah gambar.`)
      }
    }
    onSaved(m)
  }

  async function removeImage(img: Img) {
    if (!confirm('Hapus gambar ini?')) return
    try {
      await api.removeImage(img.id)
      setImages((l) => l.filter((i) => i.id !== img.id))
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function removeMarker() {
    if (!id || !confirm(`Hapus marker "${data.title}" beserta gambarnya? Tidak bisa dibatalkan.`)) return
    try {
      await api.remove(id)
      onDeleted()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  function speak() {
    const u = new SpeechSynthesisUtterance(`Dalam ${data.trigger_radius || 0} meter, ada ${data.voice_text || data.title}.`)
    u.lang = 'id-ID'
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  }

  return (
    <form onSubmit={save} className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
        <button type="button" onClick={onCancel} aria-label="Kembali" className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100"><ArrowLeft size={18} /></button>
        <h2 className="text-base font-semibold text-gray-900">{id ? 'Edit Marker' : 'Marker Baru'}</h2>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <p className="rounded-md bg-primary-light p-3 text-xs text-gray-700">
          Klik peta atau geser pin untuk menentukan lokasi. Lingkaran menunjukkan jarak peringatan suara.
        </p>

        <div>
          <label className="label">Judul *</label>
          <input className="input" value={data.title} onChange={(e) => set('title', e.target.value)} required />
        </div>

        <div>
          <label className="label">Kategori *</label>
          <select className="input" value={data.category_id} onChange={(e) => set('category_id', Number(e.target.value))}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
          </select>
        </div>

        <div>
          <label className="label">Tempel koordinat (salin dari Google Maps)</label>
          <input className="input" value={paste} onChange={(e) => onPaste(e.target.value)} placeholder="-5.3585, 104.974" />
          {paste && !pasted && <p className="mt-1.5 text-xs text-danger">Format tidak dikenali. Contoh: -5.3585, 104.974</p>}
          {pasted && <p className="mt-1.5 text-xs text-success-text">✓ Lokasi diatur ke {pasted.lat}, {pasted.lng}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Latitude</label>
            <input className="input" type="number" step="any" value={Number.isNaN(data.lat) ? '' : data.lat}
              onChange={(e) => set('lat', num(e.target.value))} onBlur={locate} required />
          </div>
          <div>
            <label className="label">Longitude</label>
            <input className="input" type="number" step="any" value={Number.isNaN(data.lng) ? '' : data.lng}
              onChange={(e) => set('lng', num(e.target.value))} onBlur={locate} required />
          </div>
        </div>

        <div>
          <label className="label">Deskripsi (tampil ke user)</label>
          <textarea className="input" rows={4} value={data.description} onChange={(e) => set('description', e.target.value)} />
        </div>

        <div className="grid grid-cols-2 items-end gap-3">
          <div>
            <label className="label">Radius suara (m)</label>
            <input className="input" type="number" min={10} max={5000} value={Number.isNaN(data.trigger_radius) ? '' : data.trigger_radius}
              onChange={(e) => set('trigger_radius', num(e.target.value))} required />
          </div>
          <div className="space-y-1.5 pb-2.5">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={data.active} onChange={(e) => set('active', e.target.checked)} />
              Aktif di aplikasi user
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={data.announce} onChange={(e) => set('announce', e.target.checked)} />
              Beri peringatan suara
            </label>
          </div>
        </div>

        <div>
          <label className="label">Nama yang disebut di suara peringatan</label>
          <textarea className="input" rows={2} placeholder="titik rawan kecelakaan di Jalinbar kilometer 36 sampai 37"
            value={data.voice_text} onChange={(e) => set('voice_text', e.target.value)} />
          <p className="mt-1 text-xs text-gray-500">Aplikasi mengucapkan: “Dalam {data.trigger_radius || 0} meter, ada …”. Kosong = memakai judul marker.</p>
          <button type="button" onClick={speak}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline disabled:text-gray-400 disabled:no-underline">
            <Volume2 size={14} /> Dengarkan
          </button>
        </div>

        <div>
          <label className="label">Gambar</label>
          {images.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {images.map((img) => (
                <div key={img.id} className="relative">
                  <img src={img.url} className="h-16 w-16 rounded-md border border-gray-200 object-cover" />
                  <button type="button" onClick={() => removeImage(img)} title="Hapus gambar"
                    className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-danger text-white hover:bg-danger-active"><X size={12} /></button>
                </div>
              ))}
            </div>
          )}
          <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-600 hover:border-primary hover:text-primary">
            <ImagePlus size={20} />
            <span>{files.length ? `${files.length} gambar dipilih` : 'Pilih gambar (JPG/PNG/WebP, maks 5 MB)'}</span>
            <input type="file" multiple hidden accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          </label>
        </div>

        {error && <p className="rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
      </div>

      <div className="flex gap-2 border-t border-gray-200 p-4">
        <button disabled={busy} className="btn btn-primary flex-1">{busy ? 'Menyimpan…' : 'Simpan'}</button>
        <button type="button" onClick={onCancel} className="btn btn-light">Batal</button>
        {id && (
          <button type="button" onClick={removeMarker} aria-label="Hapus marker" title="Hapus marker" className="btn btn-light-danger px-3"><Trash2 size={16} /></button>
        )}
      </div>
    </form>
  )
}
