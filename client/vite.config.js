import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Service worker: precaches the whole app (including pdf.js) so it loads and works with no network.
    // injectManifest (our own src/sw.js) instead of generateSW: workbox's generator breaks on
    // project paths containing an apostrophe, e.g. "SNH'26".
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'autoUpdate',
      injectRegister: 'script', // external registerSW.js keeps the strict CSP (no inline script)
      injectManifest: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,pdf,csv}'],
        // The AI model (29 MB) and ONNX runtime (21 MB) are cached on first use instead (see sw.js).
        globIgnores: ['models/**', 'ort/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024, // pdf.js worker is ~1.4 MB
      },
      includeAssets: ['icon.svg', 'samples/*'],
      manifest: {
        name: 'PrivacyGate',
        short_name: 'PrivacyGate',
        description: 'Browser-first, privacy-preserving loan pre-check',
        theme_color: '#09090b',
        background_color: '#09090b',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
  worker: { format: 'es' }, // module workers with code-splitting (Transformers.js loads ONNX Runtime lazily)
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4000' },
  },
});
