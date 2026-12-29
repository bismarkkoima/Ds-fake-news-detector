import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Everything (fonts, icons, code) is inlined: dist/index.html is the whole app and runs offline.
export default defineConfig({
  base: './',
  plugins: [react(), tailwind(), viteSingleFile()],
  build: { assetsInlineLimit: 1e8, chunkSizeWarningLimit: 3000 },
})
