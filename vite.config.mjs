import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Served from GitHub Pages at https://guywaks1.github.io/building-a-city/
const BASE = '/building-a-city/';

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // icons (home screen, favicon, apple-touch-icon) are generated from this one SVG
      pwaAssets: { image: 'public/icon.svg', preset: 'minimal-2023' },
      manifest: {
        name: 'בניית עיר',
        short_name: 'בניית עיר',
        description: 'בדיקת פתרון לתרגיל בניית עיר',
        lang: 'he',
        dir: 'rtl',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f3f5f2',
        theme_color: '#1f6f5c',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,woff2}'],
      },
    }),
  ],
});
