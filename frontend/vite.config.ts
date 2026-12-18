import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function readAppVersion(): string {
  for (const candidate of [
    path.resolve(__dirname, '../VERSION'),
    path.resolve(__dirname, './VERSION'),
  ]) {
    if (fs.existsSync(candidate)) {
      const v = fs.readFileSync(candidate, 'utf-8').trim()
      if (v) return v
    }
  }
  const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, './package.json'), 'utf-8'))
  return pkg.version || '0.0.0'
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(readAppVersion()),
  },
  server: {
    proxy: {
      '/ws': {
        target: 'ws://localhost:8000',
        ws: true,
      },
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
