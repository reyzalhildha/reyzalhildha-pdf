import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './', // relative base + HashRouter => works on any static host / sub-folder
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1500,
  },
})
