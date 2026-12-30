import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'FamilyHub',
        short_name: 'FamilyHub',
        description: 'Gestione condivisa di scadenze, abbonamenti e promemoria familiari',
        theme_color: '#FFB39E',
        background_color: '#FFF1E6',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'it-IT',
        // Android: FamilyHub compare nel menu "Condividi" di foto e messaggi.
        share_target: {
          action: '/condividi',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [{ name: 'file', accept: ['image/*', 'application/pdf'] }],
          },
        },
        shortcuts: [
          { name: 'Scansiona', url: '/scansiona' },
          { name: 'Scadenze', url: '/scadenze' },
          { name: 'Buoni', url: '/buoni' },
        ],
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        importScripts: ['share-target.js'],
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        runtimeCaching: [
          {
            // Solo i dati: allegati, login e lettura AI non vanno in cache.
            urlPattern: ({ url }) =>
              url.origin.endsWith('.supabase.co') && url.pathname.startsWith('/rest/v1/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api',
              expiration: { maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
})
