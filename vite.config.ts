import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { NOVIDADES_APP, VERSAO_APP } from './src/versao.ts'

/** Em `vite dev`, espelha as functions `/api/nfce` e `/api/ocr` (mesmo código da Vercel). */
function apiDevPlugin(): Plugin {
  return {
    name: 'api-dev',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/nfce') && !req.url?.startsWith('/api/ocr')) return next()
        try {
          const chunks: Buffer[] = []
          await new Promise<void>((resolve, reject) => {
            req.on('data', (c) => chunks.push(c))
            req.on('end', () => resolve())
            req.on('error', reject)
          })
          const raw = Buffer.concat(chunks).toString('utf8')
          let body: unknown = undefined
          if (raw) { try { body = JSON.parse(raw) } catch { body = raw } }
          const url = new URL(req.url, 'http://localhost')
          const query: Record<string, string> = Object.fromEntries(url.searchParams)
          const fakeRes = {
            statusCode: 200,
            status(n: number) { this.statusCode = n; return this },
            setHeader(k: string, v: string) { res.setHeader(k, v) },
            json(b: unknown) {
              res.statusCode = this.statusCode
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify(b))
            },
          }
          if (req.url.startsWith('/api/nfce')) {
            const mod = await server.ssrLoadModule('/api/nfce.ts')
            await mod.default({ method: req.method, query, body }, fakeRes)
          } else {
            const mod = await server.ssrLoadModule('/api/ocr.ts')
            await mod.default({ method: req.method, query, body, headers: req.headers }, fakeRes)
          }
        } catch (e) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ erro: e instanceof Error ? e.message : 'erro' }))
        }
      })
    },
  }
}


const buildId = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VITE_BUILD_ID || VERSAO_APP

function financasVersao(): Plugin {
  const corpo = JSON.stringify({
    versao: VERSAO_APP,
    buildId,
    novidades: NOVIDADES_APP,
  }, null, 2)
  return {
    name: 'financas-versao',
    config() {
      return {
        define: {
          'import.meta.env.VITE_APP_VERSION': JSON.stringify(VERSAO_APP),
          'import.meta.env.VITE_BUILD_ID': JSON.stringify(buildId),
        },
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0]
        if (url === '/version.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(corpo)
          return
        }
        next()
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: corpo })
    },
  }
}

export default defineConfig({
  plugins: [financasVersao(), apiDevPlugin(), react(), VitePWA({
    registerType: 'prompt',
    includeAssets: ['icon.svg'],
    manifest: { name: 'Minhas Finanças', short_name: 'Finanças', lang: 'pt-BR', start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#059669',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] },
    workbox: {
      globPatterns: ['**/*.{js,mjs,css,html,svg,png,wasm}'],
      maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      skipWaiting: false,
      clientsClaim: true,
      navigateFallbackDenylist: [/^\/api\//, /^\/version\.json/],
      runtimeCaching: [
        { urlPattern: /^https:\/\/(cdn\.jsdelivr\.net|tessdata\.projectnaptha\.com|unpkg\.com)\//, handler: 'CacheFirst', options: { cacheName: 'ocr-assets', expiration: { maxEntries: 30, maxAgeSeconds: 60*60*24*90 } } },
        { urlPattern: /^https:\/\/brasilapi\.com\.br\/api\/cnpj\//, handler: 'StaleWhileRevalidate', options: { cacheName: 'cnpj', expiration: { maxEntries: 500 } } },
        { urlPattern: /\/api\/(nfce|ocr)/, handler: 'NetworkOnly' },
      ],
    }
  })]
})
