/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages: приложение живёт по адресу https://<user>.github.io/sleephub/
export default defineConfig({
  base: '/sleephub/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'SleepHub',
        short_name: 'SleepHub',
        description: 'Приложение-компаньон для концепции «умная кровать» (с эмулятором)',
        lang: 'ru',
        theme_color: '#141a33',
        background_color: '#141a33',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/sleephub/',
        scope: '/sleephub/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // офлайн-кэш всех ассетов сборки
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: '/sleephub/index.html',
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
