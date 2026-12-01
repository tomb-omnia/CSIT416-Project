import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// base './' so the built site works from any path (e.g. GitHub Pages) with HashRouter.
// The /api proxy is only used by the local dev server (full mode, CLAUDE.md Section 3.1);
// the Pages build never talks to a backend.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiPort = env.PHISHGUARD_API_PORT || '8787'
  return {
    base: './',
    plugins: [react(), tailwindcss()],
    server: {
      proxy: { '/api': `http://127.0.0.1:${apiPort}` },
      watch: { ignored: ['**/data/**', '**/.claude/**', '**/server/**'] },
    },
    // recharts makes the single bundle ~950 kB; acceptable for a demo prototype.
    build: { chunkSizeWarningLimit: 1200 },
  }
})
