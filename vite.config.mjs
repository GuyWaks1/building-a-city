import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { minimal2023Preset, createAppleSplashScreens, combinePresetAndAppleSplashScreens } from '@vite-pwa/assets-generator/config';

// launch screens for every iPhone and iPad size: the icon on the app's paper colour (dark in dark mode)
const preset = combinePresetAndAppleSplashScreens(
  minimal2023Preset,
  createAppleSplashScreens({
    padding: 0.35,
    resizeOptions: { background: '#f3f5f2', fit: 'contain' },
    darkResizeOptions: { background: '#121816', fit: 'contain' },
    linkMediaOptions: { log: false, addMediaScreen: true, basePath: '', xhtml: false },
  }),
);

// Where the app lives. GitHub Pages serves it at https://guywaks1.github.io/building-a-city/;
// Cloudflare Pages serves it at the site root, so its build sets BASE_PATH=/ .
const BASE = process.env.BASE_PATH || '/building-a-city/';

export default defineConfig({
  base: BASE,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // icons (home screen, favicon, apple-touch-icon) are generated from this one SVG
      pwaAssets: { image: 'public/icon.svg', preset, includeHtmlHeadLinks: true },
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
        // launch screens are only read by iOS when the app is added to the home screen
        globIgnores: ['**/apple-splash-*'],
        // the card model and its runtime (several MB) are fetched the first time a photo is read,
        // then kept for offline use; their names change with their contents, so a kept copy is right
        runtimeCaching: [{
          urlPattern: /\.(onnx|wasm)$/,
          handler: 'CacheFirst',
          options: { cacheName: 'card-model', expiration: { maxEntries: 6 } },
        }],
      },
    }),
  ],
  // the photo tests read whole pictures; on a slow CI machine one can pass the 5 s default
  test: { testTimeout: 30000 },
});
