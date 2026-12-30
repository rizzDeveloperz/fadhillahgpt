import type { IncomingMessage, ServerResponse } from 'node:http'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'
import { createProxyHandler } from './api/proxy.ts'

interface MinimalMiddleware {
  use: (path: string, handler: (req: IncomingMessage, res: ServerResponse) => void) => void
}

/**
 * Di produksi, /api/proxy dilayani Vercel sebagai fungsi serverless (api/proxy.ts).
 * Plugin ini memasang handler yang sama di dev server dan vite preview agar perilakunya identik
 * dan dapat diuji E2E; host loopback hanya diizinkan di server pengembangan ini.
 */
function proxyDevMiddleware(): Plugin {
  const handler = createProxyHandler({
    allowedHosts: ['xrouter.rfnintern.biz.id', '127.0.0.1', 'localhost'],
    allowInsecureHosts: ['127.0.0.1', 'localhost'],
  })

  const register = (middlewares: MinimalMiddleware) => {
    middlewares.use('/api/proxy', (req, res) => {
      // Connect mengupas awalan mount; handler perlu URL utuh untuk membaca ?url=.
      req.url = `/api/proxy${req.url ?? ''}`
      void handler(req, res)
    })
  }

  return {
    name: 'fadhillahgpt-proxy',
    configureServer(server) {
      register(server.middlewares as unknown as MinimalMiddleware)
    },
    configurePreviewServer(server) {
      register(server.middlewares as unknown as MinimalMiddleware)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), proxyDevMiddleware()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: false,
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
})
