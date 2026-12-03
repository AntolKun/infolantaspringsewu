import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError, type User } from './api'

type Auth = {
  user: User | null
  loading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const Ctx = createContext<Auth>(null!)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Hanya jawaban 401 yang berarti belum login. Server sedang restart / gangguan sesaat dicoba lagi, jangan langsung dianggap logout.
    let stop = false
    const check = (tries: number) =>
      api.me()
        .then((u) => { setUser(u); setLoading(false) })
        .catch((e) => {
          if (stop) return
          if (e instanceof ApiError && e.status === 401 || tries >= 4) { setUser(null); setLoading(false) }
          else setTimeout(() => check(tries + 1), 1500)
        })
    check(0)
    const out = () => setUser(null) // sesi habis di tengah pemakaian
    window.addEventListener('unauthorized', out)
    return () => { stop = true; window.removeEventListener('unauthorized', out) }
  }, [])

  const login = async (username: string, password: string) => setUser(await api.login(username, password))
  const logout = async () => {
    await api.logout().catch(() => {})
    setUser(null)
  }

  return <Ctx.Provider value={{ user, loading, login, logout }}>{children}</Ctx.Provider>
}
