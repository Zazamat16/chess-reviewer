import { copyFileSync, mkdirSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

// The engine's .js file loads the .wasm file that sits next to it, so both are served
// unbundled and under their own names. The licence has to travel with them.
mkdirSync('public/engine', { recursive: true })
for (const [from, to] of [
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
  ['Copying.txt', 'stockfish-licence.txt'],
] as const)
  copyFileSync(`node_modules/stockfish/${from}`, `public/engine/${to}`)

export default defineConfig({
  // Relative paths, so one build works at a domain root and under /<repo>/ on GitHub Pages.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: 'Chess Reviewer',
        short_name: 'Reviewer',
        description: 'Reviews your finished chess games and trains you on your own mistakes.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#14171c',
        theme_color: '#14171c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,txt}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // The licence texts of the bundled libraries must be published along with them.
  build: { target: 'safari16.4', license: { fileName: 'third-party-licenses.txt' } },
  test: { include: ['src/**/*.test.ts'] },
})
