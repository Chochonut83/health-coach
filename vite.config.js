import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  base: process.env.BASE_PATH || '/',
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist', chunkSizeWarningLimit: 900 },
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['icons/*.png'],
    workbox: {
      globIgnores: ['share-sw.js'], globPatterns: ['**/*.{js,css,html,woff2,wasm,json}', 'icons/*.png'],
      maximumFileSizeToCacheInBytes: 5e6,
      importScripts: ['share-sw.js'],
      cacheId: 'health-coach', cleanupOutdatedCaches: true, clientsClaim: true, skipWaiting: true,
    },
    manifest: {
      name: 'Health Coach', short_name: 'Health Coach', description: 'Private nutrition log and coach.',
      display: 'standalone', orientation: 'portrait', background_color: '#0f4a3b', theme_color: '#0f4a3b',
      start_url: '.', scope: '.', id: 'health-coach', categories: ['health', 'food'],
      // Android: Health Coach appears in the share menu, so Hevy's export can be sent straight here.
      share_target: { action: 'share-target', method: 'POST', enctype: 'multipart/form-data', params: { title: 'title', text: 'text', files: [{ name: 'file', accept: ['text/csv', 'text/comma-separated-values', 'text/plain', '.csv', 'image/*'] }] } },
      icons: [192, 512].flatMap((s) => [
        { src: `icons/icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'any' },
        { src: `icons/maskable-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose: 'maskable' }]),
    },
  })],
}));
