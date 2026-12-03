import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const api = { target: 'http://localhost:3001' }

export default defineConfig({
  base: '/admin/', // admin dilayani di /admin/, aplikasi user di /, supaya keduanya bisa memakai satu alamat/tunnel
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': api, '/uploads': api, '/tiles': api } },
})
