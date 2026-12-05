import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Activity, ChevronRight, DatabaseBackup, KeyRound, LayoutDashboard, LogOut, MapPin, MapPinned, Menu, Route, SearchX, Settings, Tags, TrafficCone, type LucideIcon } from 'lucide-react'
import { useAuth } from './auth'

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean }

const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Beranda', items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }] },
  {
    group: 'Data Peta',
    items: [
      { to: '/marker', label: 'Marker', icon: MapPin },
      { to: '/kategori', label: 'Kategori', icon: Tags },
      { to: '/koridor', label: 'Koridor & Alternatif', icon: Route },
    ],
  },
  {
    group: 'Operasional',
    items: [
      { to: '/status', label: 'Status Jalan', icon: TrafficCone },
      { to: '/pencarian-gagal', label: 'Pencarian Gagal', icon: SearchX },
    ],
  },
  {
    group: 'Sistem',
    items: [
      { to: '/pemantauan', label: 'Pemantauan', icon: Activity },
      { to: '/backup', label: 'Backup', icon: DatabaseBackup },
      { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
    ],
  },
]

const TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/marker': 'Marker',
  '/kategori': 'Kategori',
  '/koridor': 'Koridor & Alternatif',
  '/status': 'Status Jalan',
  '/pencarian-gagal': 'Pencarian Gagal',
  '/pemantauan': 'Pemantauan',
  '/backup': 'Backup',
  '/pengaturan': 'Pengaturan',
}

function UserMenu() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-3 rounded-md p-1 hover:bg-gray-100">
        <span className="grid h-9 w-9 place-items-center rounded-md bg-primary-light text-sm font-semibold text-primary">
          {user?.name.charAt(0).toUpperCase()}
        </span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-semibold text-gray-900">{user?.name}</span>
          <span className="block text-xs text-gray-500">@{user?.username}</span>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 z-[3000] mt-2 w-60 rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
          <div className="px-3 py-2">
            <div className="text-sm font-semibold text-gray-900">{user?.name}</div>
            <div className="text-xs text-gray-500">@{user?.username}</div>
          </div>
          <div className="my-1 border-t border-gray-200" />
          <Link to="/pengaturan" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 hover:text-primary">
            <KeyRound size={16} /> Ganti password
          </Link>
          <button onClick={logout} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 hover:text-danger">
            <LogOut size={16} /> Keluar
          </button>
        </div>
      )}
    </div>
  )
}

export default function Layout() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const title = TITLES[pathname] ?? ''

  return (
    <div className="flex h-dvh">
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[265px] shrink-0 flex-col bg-sidebar transition-transform lg:static lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex h-16 items-center gap-3 border-b border-sidebar-line px-6">
          <span className="grid h-9 w-9 place-items-center rounded-md bg-primary text-white"><MapPinned size={20} /></span>
          <div className="leading-tight">
            <div className="text-sm font-semibold text-white">Peta Operasi Lilin</div>
            <div className="text-xs text-sidebar-text">Satlantas Pringsewu</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5">
          {NAV.map((g) => (
            <div key={g.group} className="mb-4">
              <div className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-gray-600 uppercase">{g.group}</div>
              {g.items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `group flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                      isActive ? 'bg-sidebar-active text-white' : 'text-sidebar-text hover:bg-sidebar-active hover:text-white'}`}
                >
                  {({ isActive }) => (
                    <>
                      <n.icon size={18} className={isActive ? 'text-primary' : 'text-gray-600 group-hover:text-primary'} />
                      {n.label}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="border-t border-sidebar-line px-6 py-4 text-xs text-gray-600">Admin Panel · v0.1</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-gray-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button onClick={() => setOpen(true)} aria-label="Buka menu" className="rounded-md p-2 text-gray-600 hover:bg-gray-100 lg:hidden">
              <Menu size={20} />
            </button>
            <nav className="flex items-center gap-1.5 text-sm">
              <span className="text-gray-500">Beranda</span>
              {title && title !== 'Dashboard' && (
                <>
                  <ChevronRight size={14} className="text-gray-400" />
                  <span className="font-semibold text-gray-900">{title}</span>
                </>
              )}
            </nav>
          </div>
          <UserMenu />
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export function Page({ title, subtitle, actions, children }: {
  title: string
  subtitle?: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="mx-auto max-w-6xl p-4 lg:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  )
}
