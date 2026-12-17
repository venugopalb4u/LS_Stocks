import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Web 5191, API 8201 (LS_Hospitals uses 5190/8200)
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5191,
    fs: { allow: ['..'] }, // the Help page reads the guide from ../docs
    proxy: {
      '/api': 'http://localhost:8201',
      '/ws': { target: 'ws://localhost:8201', ws: true },
    },
  },
})
