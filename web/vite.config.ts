import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development the Go server runs on :8080 and Vite proxies the API,
// the SSE stream and the QR image so the browser stays on one origin.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: {
      '/api': 'http://localhost:8080',
      '/qr': 'http://localhost:8080',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  define: {
    global: 'globalThis',
  },
})
