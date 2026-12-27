import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Forward local API requests to Django. Server credentials stay outside the frontend.
const proxy = {
  '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
}
export default defineConfig({
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
})
