import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Bell, MapPinned, Route } from 'lucide-react'
import { useAuth } from '../auth'

export default function Login() {
  const { user, loading, login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to="/" replace />

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(username, password)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-dvh">
      <div className="flex flex-1 items-center justify-center bg-white p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-md bg-primary text-white"><MapPinned size={22} /></span>
            <span className="font-semibold text-gray-900">Peta Operasi Lilin</span>
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-gray-900">Masuk</h1>
            <p className="mt-1 text-sm text-gray-500">Admin panel Satlantas Pringsewu</p>
          </div>
          <div>
            <label className="label">Username</label>
            <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required />
          </div>
          <div>
            <label className="label">Password</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </div>
          {error && <p className="rounded-md bg-danger-light p-3 text-sm text-danger">{error}</p>}
          <button disabled={busy} className="btn btn-primary w-full">{busy ? 'Memproses…' : 'Masuk'}</button>
        </form>
      </div>

      <div className="hidden flex-1 flex-col justify-center bg-sidebar p-16 text-white lg:flex">
        <span className="mb-8 grid h-14 w-14 place-items-center rounded-lg bg-primary"><MapPinned size={30} /></span>
        <h2 className="max-w-md text-3xl leading-tight font-semibold">Peta Operasi Lilin Lampung</h2>
        <p className="mt-3 max-w-md text-sidebar-text">Kelola titik rawan, pos pengamanan, dan informasi perjalanan untuk pengguna jalan.</p>
        <ul className="mt-10 space-y-4 text-sm">
          <li className="flex items-center gap-3"><Bell size={18} className="text-primary" /> Peringatan suara sebelum titik rawan</li>
          <li className="flex items-center gap-3"><Route size={18} className="text-primary" /> Jalur alternatif saat jalan macet</li>
          <li className="flex items-center gap-3"><MapPinned size={18} className="text-primary" /> Marker lengkap dengan foto dan informasi</li>
        </ul>
      </div>
    </div>
  )
}
