import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth'
import { SettingsProvider } from './settings'
import Layout from './Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Markers from './pages/Markers'
import Categories from './pages/Categories'
import SettingsPage from './pages/SettingsPage'
import Corridors from './pages/Corridors'
import StatusJalan from './pages/StatusJalan'
import Monitor from './pages/Monitor'
import Backup from './pages/Backup'
import SearchMisses from './pages/SearchMisses'

function Protected() {
  const { user, loading } = useAuth()
  if (loading) return <p className="p-6 text-gray-500">Memuat…</p>
  if (!user) return <Navigate to="/login" replace />
  return <SettingsProvider><Layout /></SettingsProvider>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected />}>
        <Route index element={<Dashboard />} />
        <Route path="marker" element={<Markers />} />
        <Route path="kategori" element={<Categories />} />
        <Route path="koridor" element={<Corridors />} />
        <Route path="status" element={<StatusJalan />} />
        <Route path="pencarian-gagal" element={<SearchMisses />} />
        <Route path="pemantauan" element={<Monitor />} />
        <Route path="backup" element={<Backup />} />
        <Route path="pengaturan" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
