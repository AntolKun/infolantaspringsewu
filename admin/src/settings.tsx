import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, type Settings } from './api'

type Ctx = { settings: Settings; setSettings: (s: Settings) => void }
const C = createContext<Ctx>(null!)
export const useSettings = () => useContext(C)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api.settings().then(setSettings).catch((e) => setError(e.message))
  }, [])

  if (error) return <p className="p-6 text-danger">Gagal memuat pengaturan: {error}</p>
  if (!settings) return <p className="p-6 text-gray-500">Memuat…</p>
  return <C.Provider value={{ settings, setSettings }}>{children}</C.Provider>
}
