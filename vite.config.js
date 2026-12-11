import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/', // served from the domain root (Vercel); deep links are handled by the rewrite in vercel.json
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1500,
  },
})
