import { defineConfig } from 'vite';
import { site } from './scripts/site.mjs';

// The pages, sitemap, manifest and strict Content-Security-Policy come from scripts/site.mjs.
// The policy allows no third-party hosts at all; the one inline script is allowed by its hash.
export default defineConfig({
  base: './',
  plugins: [site()],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@jsquash/avif', '@jsquash/webp', 'heic-to'] },
  preview: {
    // the same headers the live site sends (public/_headers), so tests see what visitors see
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'X-Content-Type-Options': 'nosniff',
    },
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
    sourcemap: false,
  },
});
